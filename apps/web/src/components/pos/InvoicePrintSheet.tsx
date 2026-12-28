import {
  displayDate,
  formatMoney,
  type PrintFormat,
  type SaleDetailResponse,
} from '@shelf-sync/shared';
import { cn } from '@/lib/utils';

export interface InvoicePrintSheetProps {
  sale: SaleDetailResponse;
  format: PrintFormat;
  shopName: string;
  shopAddress?: string;
  shopPhone?: string;
  logoUrl?: string | null;
  currencyLabel: string;
}

export function InvoicePrintSheet({
  sale,
  format,
  shopName,
  shopAddress,
  shopPhone,
  logoUrl,
  currencyLabel,
}: InvoicePrintSheetProps) {
  const isThermal = format === 'thermal_80mm';

  return (
    <div
      dir="rtl"
      className={cn(
        'mx-auto rounded-lg border border-border bg-white text-black print:border-0 print:rounded-none',
        isThermal
          ? 'print-thermal-80mm max-w-[300px] p-3 text-xs'
          : 'print-a4 max-w-2xl p-6 text-sm',
      )}
    >
      <header
        className={cn(
          'border-b border-dashed border-gray-400 pb-3 text-center',
          !isThermal && 'flex items-start justify-between text-right border-solid pb-4',
        )}
      >
        <div className={cn('space-y-1', !isThermal && 'flex items-center gap-3 space-y-0')}>
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={shopName}
              className={cn(
                'object-contain',
                isThermal ? 'mx-auto h-10 w-10' : 'h-14 w-14 rounded-md border border-gray-200',
              )}
            />
          ) : null}
          <div>
            <h3 className={cn('font-bold', isThermal ? 'text-sm' : 'text-lg')}>
              {shopName || 'Shelf Sync POS'}
            </h3>
            {shopAddress ? <p className="text-[11px] text-gray-600">{shopAddress}</p> : null}
            {shopPhone ? (
              <p className="text-[11px] text-gray-600" dir="ltr">
                {shopPhone}
              </p>
            ) : null}
          </div>
        </div>

        <div className={cn(isThermal ? 'mt-2 space-y-0.5' : 'text-left space-y-0.5')}>
          <div className="font-bold" dir="ltr">
            {sale.invoiceNo}
          </div>
          <div className="text-[11px] text-gray-600" dir="ltr">
            {displayDate(sale.date)}
          </div>
          <div className="text-[11px]">
            العميل: <strong>{sale.customerNameSnapshot || 'عميل نقدي'}</strong>
          </div>
        </div>
      </header>

      <table className="mt-3 w-full border-collapse text-right">
        <thead>
          <tr className="border-b border-gray-400 text-[11px]">
            <th className="py-1.5">الصنف</th>
            <th className="py-1.5 text-center">الكمية</th>
            <th className="py-1.5 text-left">السعر</th>
            <th className="py-1.5 text-left">الإجمالي</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {sale.items.map((item) => (
            <tr key={item.id}>
              <td className="py-1.5 pl-1">
                <div className="font-medium">{item.productNameSnapshot}</div>
                <div className="text-[10px] text-gray-500">{item.unitLabelSnapshot}</div>
              </td>
              <td className="py-1.5 text-center tabular-nums">{item.qty}</td>
              <td className="py-1.5 text-left tabular-nums" dir="ltr">
                {formatMoney(item.unitPrice, '')}
              </td>
              <td className="py-1.5 text-left font-bold tabular-nums" dir="ltr">
                {formatMoney(item.lineTotal, '')}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-3 space-y-1 border-t border-dashed border-gray-400 pt-2.5 tabular-nums">
        <div className="flex justify-between">
          <span>المجموع الفرعي</span>
          <span dir="ltr">{formatMoney(sale.subtotal, currencyLabel)}</span>
        </div>
        {sale.discountAmount > 0 ? (
          <div className="flex justify-between text-gray-700">
            <span>الخصم</span>
            <span dir="ltr">-{formatMoney(sale.discountAmount, currencyLabel)}</span>
          </div>
        ) : null}
        {sale.taxAmount > 0 ? (
          <div className="flex justify-between text-gray-700">
            <span>ضريبة القيمة المضافة ({(sale.taxRateBps / 100).toFixed(2)}%)</span>
            <span dir="ltr">{formatMoney(sale.taxAmount, currencyLabel)}</span>
          </div>
        ) : null}
        <div
          className={cn(
            'flex justify-between border-t border-gray-300 pt-1.5 font-bold',
            isThermal ? 'text-sm' : 'text-base',
          )}
        >
          <span>الإجمالي النهائي</span>
          <span dir="ltr">{formatMoney(sale.total, currencyLabel)}</span>
        </div>

        <div className="pt-1 text-[11px] text-gray-700 space-y-0.5">
          {sale.paidCash > 0 ? (
            <div className="flex justify-between">
              <span>مدفوع كاش</span>
              <span dir="ltr">{formatMoney(sale.paidCash, currencyLabel)}</span>
            </div>
          ) : null}
          {sale.paidWallet > 0 ? (
            <div className="flex justify-between">
              <span>مدفوع محفظة</span>
              <span dir="ltr">{formatMoney(sale.paidWallet, currencyLabel)}</span>
            </div>
          ) : null}
          {sale.paidCard > 0 ? (
            <div className="flex justify-between">
              <span>مدفوع بطاقة</span>
              <span dir="ltr">{formatMoney(sale.paidCard, currencyLabel)}</span>
            </div>
          ) : null}
          <div className="flex justify-between font-bold text-black">
            <span>المتبقي</span>
            <span dir="ltr">{formatMoney(sale.remainingAmount, currencyLabel)}</span>
          </div>
        </div>
      </div>

      {sale.notes ? (
        <p className="mt-2 border-t border-gray-200 pt-2 text-[11px] text-gray-600">
          ملاحظات: {sale.notes}
        </p>
      ) : null}

      <footer className="mt-3 border-t border-dashed border-gray-400 pt-2 text-center text-[11px] text-gray-600">
        شكراً لتعاملكم معنا
      </footer>
    </div>
  );
}
