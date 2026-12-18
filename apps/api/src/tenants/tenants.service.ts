import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type BusinessPreset,
  completeOnboardingSchema,
  type PlanStatus,
  type PlanTier,
  type PrintFormat,
  type TenantContextResponse,
  updateTenantSettingsSchema,
} from '@shelf-sync/shared';
import { eq } from 'drizzle-orm';
import type { AuthContext } from '../auth/auth.types';
import { DatabaseService } from '../database/database.service';
import {
  type Tenant,
  type TenantSettings,
  tenants,
  tenantSettings,
} from '../database/schema';

function deriveSlugFromClerkOrgId(clerkOrgId: string): string {
  const cleaned = clerkOrgId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  return cleaned.length > 0 ? cleaned : `shop-${randomUUID().slice(0, 8)}`;
}

@Injectable()
export class TenantsService {
  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
  ) {}

  async resolveOrProvisionByClerkOrg(
    clerkOrgId: string,
    fallbackName?: string,
  ): Promise<Tenant> {
    const db = this.databaseService.getDb();

    const [existing] = await db
      .select()
      .from(tenants)
      .where(eq(tenants.clerkOrgId, clerkOrgId))
      .limit(1);

    if (existing) {
      return existing;
    }

    const name = fallbackName?.trim() || 'متجري';
    const slug = deriveSlugFromClerkOrgId(clerkOrgId);

    const [inserted] = await db
      .insert(tenants)
      .values({
        clerkOrgId,
        name,
        slug,
        businessPreset: 'general_retail',
        planTier: 'free',
        planStatus: 'trial',
        onboardingCompleted: false,
      })
      .onConflictDoNothing({ target: tenants.clerkOrgId })
      .returning();

    let tenant = inserted;
    if (!tenant) {
      const [refetched] = await db
        .select()
        .from(tenants)
        .where(eq(tenants.clerkOrgId, clerkOrgId))
        .limit(1);

      if (!refetched) {
        throw new Error(`Failed to provision tenant for org ${clerkOrgId}`);
      }
      tenant = refetched;
    }

    await this.databaseService.withTenant(tenant.id, async (tx) => {
      await tx
        .insert(tenantSettings)
        .values({
          tenantId: tenant.id,
          shopName: tenant.name,
        })
        .onConflictDoNothing({ target: tenantSettings.tenantId });
    });

    return tenant;
  }

  async getTenantContext(
    tenantId: string,
    auth: AuthContext,
  ): Promise<TenantContextResponse> {
    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [tenant] = await tx
        .select()
        .from(tenants)
        .where(eq(tenants.id, tenantId))
        .limit(1);

      if (!tenant) {
        throw new NotFoundException('Tenant not found');
      }

      let [settings] = await tx
        .select()
        .from(tenantSettings)
        .where(eq(tenantSettings.tenantId, tenantId))
        .limit(1);

      if (!settings) {
        const [created] = await tx
          .insert(tenantSettings)
          .values({
            tenantId,
            shopName: tenant.name,
          })
          .onConflictDoNothing({ target: tenantSettings.tenantId })
          .returning();

        if (created) {
          settings = created;
        } else {
          const [reloaded] = await tx
            .select()
            .from(tenantSettings)
            .where(eq(tenantSettings.tenantId, tenantId))
            .limit(1);
          settings = reloaded;
        }
      }

      if (!settings) {
        throw new NotFoundException('Tenant settings not found');
      }

      return this.formatTenantContext(tenant, settings, auth);
    });
  }

  async completeOnboarding(
    tenantId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<TenantContextResponse> {
    const parsed = completeOnboardingSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid onboarding payload',
        errors: parsed.error.flatten(),
      });
    }

    const input = parsed.data;
    const now = new Date();

    return this.databaseService.withTenant(tenantId, async (tx) => {
      const [updatedTenant] = await tx
        .update(tenants)
        .set({
          name: input.shopName,
          businessPreset: input.businessPreset,
          onboardingCompleted: true,
          updatedAt: now,
        })
        .where(eq(tenants.id, tenantId))
        .returning();

      if (!updatedTenant) {
        throw new NotFoundException('Tenant not found');
      }

      const [updatedSettings] = await tx
        .insert(tenantSettings)
        .values({
          tenantId,
          shopName: input.shopName,
          shopAddress: input.shopAddress,
          shopPhone: input.shopPhone,
          timezone: input.timezone,
          currencyCode: input.currencyCode,
          currencyLabel: input.currencyLabel,
          printFormat: input.printFormat,
          taxEnabled: input.taxEnabled,
          taxRateBps: input.taxRateBps,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: tenantSettings.tenantId,
          set: {
            shopName: input.shopName,
            shopAddress: input.shopAddress,
            shopPhone: input.shopPhone,
            timezone: input.timezone,
            currencyCode: input.currencyCode,
            currencyLabel: input.currencyLabel,
            printFormat: input.printFormat,
            taxEnabled: input.taxEnabled,
            taxRateBps: input.taxRateBps,
            updatedAt: now,
          },
        })
        .returning();

      return this.formatTenantContext(updatedTenant, updatedSettings, auth);
    });
  }

  async updateSettings(
    tenantId: string,
    rawInput: unknown,
    auth: AuthContext,
  ): Promise<TenantContextResponse> {
    const parsed = updateTenantSettingsSchema.safeParse(rawInput);
    if (!parsed.success) {
      throw new BadRequestException({
        message: 'Invalid tenant settings payload',
        errors: parsed.error.flatten(),
      });
    }

    const input = parsed.data;
    const now = new Date();

    return this.databaseService.withTenant(tenantId, async (tx) => {
      let tenant: Tenant | undefined;

      if (input.shopName !== undefined || input.businessPreset !== undefined) {
        const tenantPatch: Partial<typeof tenants.$inferInsert> = {
          updatedAt: now,
        };
        if (input.shopName !== undefined) {
          tenantPatch.name = input.shopName;
        }
        if (input.businessPreset !== undefined) {
          tenantPatch.businessPreset = input.businessPreset;
        }

        const [updatedTenant] = await tx
          .update(tenants)
          .set(tenantPatch)
          .where(eq(tenants.id, tenantId))
          .returning();
        tenant = updatedTenant;
      } else {
        const [existingTenant] = await tx
          .select()
          .from(tenants)
          .where(eq(tenants.id, tenantId))
          .limit(1);
        tenant = existingTenant;
      }

      if (!tenant) {
        throw new NotFoundException('Tenant not found');
      }

      const settingsPatch: Partial<typeof tenantSettings.$inferInsert> = {
        updatedAt: now,
      };
      if (input.shopName !== undefined) settingsPatch.shopName = input.shopName;
      if (input.shopAddress !== undefined)
        settingsPatch.shopAddress = input.shopAddress;
      if (input.shopPhone !== undefined)
        settingsPatch.shopPhone = input.shopPhone;
      if (input.timezone !== undefined) settingsPatch.timezone = input.timezone;
      if (input.currencyCode !== undefined)
        settingsPatch.currencyCode = input.currencyCode;
      if (input.currencyLabel !== undefined)
        settingsPatch.currencyLabel = input.currencyLabel;
      if (input.printFormat !== undefined)
        settingsPatch.printFormat = input.printFormat;
      if (input.taxEnabled !== undefined)
        settingsPatch.taxEnabled = input.taxEnabled;
      if (input.taxRateBps !== undefined)
        settingsPatch.taxRateBps = input.taxRateBps;

      const [updatedSettings] = await tx
        .update(tenantSettings)
        .set(settingsPatch)
        .where(eq(tenantSettings.tenantId, tenantId))
        .returning();

      if (!updatedSettings) {
        throw new NotFoundException('Tenant settings not found');
      }

      return this.formatTenantContext(tenant, updatedSettings, auth);
    });
  }

  private formatTenantContext(
    tenant: Tenant,
    settings: TenantSettings,
    auth: AuthContext,
  ): TenantContextResponse {
    return {
      user: {
        id: auth.userId,
        role: auth.role,
        permissions: Array.from(auth.permissions),
      },
      tenant: {
        id: tenant.id,
        clerkOrgId: tenant.clerkOrgId,
        name: tenant.name,
        slug: tenant.slug,
        businessPreset: tenant.businessPreset as BusinessPreset,
        planTier: tenant.planTier as PlanTier,
        planStatus: tenant.planStatus as PlanStatus,
        onboardingCompleted: tenant.onboardingCompleted,
      },
      settings: {
        shopName: settings.shopName,
        shopAddress: settings.shopAddress,
        shopPhone: settings.shopPhone,
        timezone: settings.timezone,
        currencyCode: settings.currencyCode,
        currencyLabel: settings.currencyLabel,
        taxEnabled: settings.taxEnabled,
        taxRateBps: settings.taxRateBps,
        printFormat: settings.printFormat as PrintFormat,
        openingStockDone: settings.openingStockDone,
        nextInvoiceSerial: settings.nextInvoiceSerial,
      },
    };
  }
}
