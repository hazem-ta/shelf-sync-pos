import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  type EmailDispatchResponse,
  formatMoney,
  type SaleDetailResponse,
} from '@shelf-sync/shared';
import { and, asc, eq, gt, lte } from 'drizzle-orm';
import { Resend } from 'resend';
import { loadEnv } from '../config/env';
import { DatabaseService } from '../database/database.service';
import { products, type TenantSettings } from '../database/schema';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly apiKey?: string;
  private readonly fromEmail: string;
  private readonly resend: Resend | null;

  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
  ) {
    const env = loadEnv();
    this.apiKey = env.RESEND_API_KEY;
    this.fromEmail = env.RESEND_FROM_EMAIL;
    this.resend = this.apiKey ? new Resend(this.apiKey) : null;
  }

  private isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  }

  async sendSaleInvoiceEmail(
    _tenantId: string,
    sale: SaleDetailResponse,
    settings: TenantSettings,
    to: string,
  ): Promise<EmailDispatchResponse> {
    const trimmedTo = to.trim();
    if (!this.isValidEmail(trimmedTo)) {
      throw new BadRequestException('البريد الإلكتروني غير صالح');
    }

    if (!this.resend) {
      return {
        sent: false,
        messageId: null,
        reason: 'unconfigured',
      };
    }

    const currency = settings.currencyLabel || 'ج.م';
    const shopName = (settings.shopName || 'Shelf Sync POS').replace(
      /[\r\n\0]+/g,
      ' ',
    );
    const rowsHtml = sale.items
      .map(
        (item) => `
          <tr>
            <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(item.productNameSnapshot)}</td>
            <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${item.qty} ${escapeHtml(item.unitLabelSnapshot)}</td>
            <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:left;" dir="ltr">${escapeHtml(formatMoney(item.unitPrice, currency))}</td>
            <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:left;" dir="ltr">${escapeHtml(formatMoney(item.lineTotal, currency))}</td>
          </tr>`,
      )
      .join('');

    const html = `
      <div dir="rtl" style="font-family:Tajawal,Arial,sans-serif;max-width:640px;margin:0 auto;padding:24px;color:#111827;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;">
        <h2 style="margin:0 0 8px;">${escapeHtml(shopName)}</h2>
        <p style="margin:0 0 16px;color:#4b5563;">فاتورة بيع رقم <strong dir="ltr">${escapeHtml(sale.invoiceNo)}</strong> — التاريخ: <span dir="ltr">${escapeHtml(sale.date)}</span></p>
        ${sale.customerNameSnapshot ? `<p style="margin:0 0 12px;">العميل: <strong>${escapeHtml(sale.customerNameSnapshot)}</strong></p>` : ''}
        <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
          <thead>
            <tr style="background:#f9fafb;">
              <th style="padding:8px;text-align:right;border-bottom:2px solid #e5e7eb;">الصنف</th>
              <th style="padding:8px;text-align:center;border-bottom:2px solid #e5e7eb;">الكمية</th>
              <th style="padding:8px;text-align:left;border-bottom:2px solid #e5e7eb;">السعر</th>
              <th style="padding:8px;text-align:left;border-bottom:2px solid #e5e7eb;">الإجمالي</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
        <div style="border-top:2px solid #e5e7eb;padding-top:12px;font-size:14px;line-height:1.8;">
          <div>المجموع الفرعي: <strong dir="ltr">${escapeHtml(formatMoney(sale.subtotal, currency))}</strong></div>
          ${sale.discountAmount > 0 ? `<div>الخصم: <strong dir="ltr">${escapeHtml(formatMoney(sale.discountAmount, currency))}</strong></div>` : ''}
          ${sale.taxAmount > 0 ? `<div>ضريبة القيمة المضافة: <strong dir="ltr">${escapeHtml(formatMoney(sale.taxAmount, currency))}</strong></div>` : ''}
          <div style="font-size:16px;">الإجمالي النهائي: <strong dir="ltr">${escapeHtml(formatMoney(sale.total, currency))}</strong></div>
          <div>المدفوع: <strong dir="ltr">${escapeHtml(formatMoney(sale.paidTotal, currency))}</strong></div>
          <div>المتبقي: <strong dir="ltr">${escapeHtml(formatMoney(sale.remainingAmount, currency))}</strong></div>
        </div>
        ${settings.shopPhone || settings.shopAddress ? `<p style="margin-top:20px;font-size:12px;color:#6b7280;">${escapeHtml(settings.shopAddress)} ${settings.shopPhone ? `— ${escapeHtml(settings.shopPhone)}` : ''}</p>` : ''}
      </div>
    `;

    try {
      const response = await this.resend.emails.send({
        from: this.fromEmail,
        to: [trimmedTo],
        subject: `فاتورة بيع ${sale.invoiceNo} - ${shopName}`,
        html,
      });

      if (response.error) {
        this.logger.warn(
          `Resend rejected sale invoice email (${sale.invoiceNo}): ${response.error.name ?? 'error'}`,
        );
        return {
          sent: false,
          messageId: null,
          reason: 'send_failed',
        };
      }

      return {
        sent: true,
        messageId: response.data?.id ?? null,
      };
    } catch (err) {
      this.logger.warn(
        `Failed to dispatch sale invoice email (${sale.invoiceNo}): ${err instanceof Error ? err.message : String(err)}`,
      );
      return {
        sent: false,
        messageId: null,
        reason: 'send_failed',
      };
    }
  }

  async sendLowStockAlert(
    tenantId: string,
    to: string,
  ): Promise<EmailDispatchResponse> {
    const trimmedTo = to.trim();
    if (!this.isValidEmail(trimmedTo)) {
      throw new BadRequestException('البريد الإلكتروني غير صالح');
    }

    const lowStockItems = await this.databaseService.withTenant(
      tenantId,
      async (tx) =>
        tx
          .select({
            id: products.id,
            name: products.name,
            minorUnitLabel: products.minorUnitLabel,
            stockQty: products.stockQty,
            lowStockThreshold: products.lowStockThreshold,
          })
          .from(products)
          .where(
            and(
              eq(products.tenantId, tenantId),
              eq(products.isActive, true),
              gt(products.lowStockThreshold, 0),
              lte(products.stockQty, products.lowStockThreshold),
            ),
          )
          .orderBy(asc(products.stockQty), asc(products.name)),
    );

    if (lowStockItems.length === 0) {
      return {
        sent: false,
        messageId: null,
        reason: 'no_low_stock',
      };
    }

    if (!this.resend) {
      return {
        sent: false,
        messageId: null,
        reason: 'unconfigured',
      };
    }

    const rowsHtml = lowStockItems
      .map(
        (item) => `
          <tr>
            <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(item.name)}</td>
            <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${item.stockQty} ${escapeHtml(item.minorUnitLabel)}</td>
            <td style="padding:8px;border-bottom:1px solid #e5e7eb;text-align:center;">${item.lowStockThreshold} ${escapeHtml(item.minorUnitLabel)}</td>
          </tr>`,
      )
      .join('');

    const html = `
      <div dir="rtl" style="font-family:Tajawal,Arial,sans-serif;max-width:640px;margin:0 auto;padding:24px;color:#111827;background:#ffffff;border:1px solid #e5e7eb;border-radius:12px;">
        <h2 style="margin:0 0 8px;">تنبيه نواقص المخزون</h2>
        <p style="margin:0 0 16px;color:#4b5563;">يوجد <strong>${lowStockItems.length}</strong> صنف وصل أو انخفض عن حد التنبيه.</p>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <thead>
            <tr style="background:#fef3c7;">
              <th style="padding:8px;text-align:right;border-bottom:2px solid #f59e0b;">الصنف</th>
              <th style="padding:8px;text-align:center;border-bottom:2px solid #f59e0b;">الرصيد الحالي</th>
              <th style="padding:8px;text-align:center;border-bottom:2px solid #f59e0b;">حد التنبيه</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    `;

    try {
      const response = await this.resend.emails.send({
        from: this.fromEmail,
        to: [trimmedTo],
        subject: `تنبيه نواقص المخزون (${lowStockItems.length} أصناف)`,
        html,
      });

      if (response.error) {
        this.logger.warn(
          `Resend rejected low stock alert email: ${response.error.name ?? 'error'}`,
        );
        return {
          sent: false,
          messageId: null,
          reason: 'send_failed',
        };
      }

      return {
        sent: true,
        messageId: response.data?.id ?? null,
      };
    } catch (err) {
      this.logger.warn(
        `Failed to dispatch low stock alert email: ${err instanceof Error ? err.message : String(err)}`,
      );
      return {
        sent: false,
        messageId: null,
        reason: 'send_failed',
      };
    }
  }
}
