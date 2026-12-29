import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  BUSINESS_PRESET_DEFINITIONS,
  type BusinessPreset,
  completeOnboardingSchema,
  normalizeName,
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
  categories,
  type Tenant,
  type TenantSettings,
  tenants,
  tenantSettings,
  units,
} from '../database/schema';
import { BalanceService } from '../domain/balance.service';
import { StorageService } from '../storage/storage.service';

function deriveSlugFromClerkOrgId(clerkOrgId: string): string {
  const cleaned = clerkOrgId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);

  return cleaned.length > 0 ? cleaned : `shop-${randomUUID().slice(0, 8)}`;
}

const TENANT_CACHE_TTL_MS = 30_000;
const TENANT_CACHE_MAX = 1000;

@Injectable()
export class TenantsService {
  private readonly tenantByOrgCache = new Map<
    string,
    { tenant: Tenant; expiresAt: number }
  >();

  constructor(
    @Inject(DatabaseService) private readonly databaseService: DatabaseService,
    @Inject(BalanceService) private readonly balanceService: BalanceService,
    @Inject(StorageService) private readonly storageService: StorageService,
  ) {}

  private cacheTenant(tenant: Tenant): void {
    if (this.tenantByOrgCache.size >= TENANT_CACHE_MAX) {
      const oldest = this.tenantByOrgCache.keys().next().value;
      if (oldest !== undefined) {
        this.tenantByOrgCache.delete(oldest);
      }
    }
    this.tenantByOrgCache.set(tenant.clerkOrgId, {
      tenant,
      expiresAt: Date.now() + TENANT_CACHE_TTL_MS,
    });
  }

  private invalidateTenantCache(clerkOrgId: string): void {
    this.tenantByOrgCache.delete(clerkOrgId);
  }

  async resolveOrProvisionByClerkOrg(
    clerkOrgId: string,
    fallbackName?: string,
  ): Promise<Tenant> {
    const cached = this.tenantByOrgCache.get(clerkOrgId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.tenant;
    }

    const db = this.databaseService.getDb();

    const [existing] = await db
      .select()
      .from(tenants)
      .where(eq(tenants.clerkOrgId, clerkOrgId))
      .limit(1);

    if (existing) {
      this.cacheTenant(existing);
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

    this.cacheTenant(tenant);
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
    const presetDef = BUSINESS_PRESET_DEFINITIONS[input.businessPreset];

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

      if (presetDef.defaultCategories.length > 0) {
        await tx
          .insert(categories)
          .values(
            presetDef.defaultCategories.map((name, index) => ({
              tenantId,
              name,
              normalizedName: normalizeName(name),
              sortOrder: index,
            })),
          )
          .onConflictDoNothing({
            target: [categories.tenantId, categories.normalizedName],
          });
      }

      if (presetDef.defaultUnits.length > 0) {
        await tx
          .insert(units)
          .values(
            presetDef.defaultUnits.map((name) => ({
              tenantId,
              name,
              normalizedName: normalizeName(name),
            })),
          )
          .onConflictDoNothing({
            target: [units.tenantId, units.normalizedName],
          });
      }

      this.invalidateTenantCache(updatedTenant.clerkOrgId);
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

    if (input.logoObjectKey !== undefined && input.logoObjectKey !== null) {
      this.storageService.assertKeyBelongsToTenant(
        tenantId,
        input.logoObjectKey,
        'logos',
      );
    }

    return this.databaseService.withTenant(tenantId, async (tx) => {
      if (input.cardSafeEnabled === false) {
        await this.balanceService.lockSafes(tx, tenantId);
        const balances = await this.balanceService.computeSafeBalances(
          tx,
          tenantId,
        );
        if (balances.card !== 0) {
          throw new BadRequestException(
            'لا يمكن تعطيل خزنة البطاقات طالما يوجد بها رصيد حالي',
          );
        }
      }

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
      if (input.logoObjectKey !== undefined)
        settingsPatch.logoObjectKey = input.logoObjectKey;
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
      if (input.cardSafeEnabled !== undefined)
        settingsPatch.cardSafeEnabled = input.cardSafeEnabled;

      const [updatedSettings] = await tx
        .update(tenantSettings)
        .set(settingsPatch)
        .where(eq(tenantSettings.tenantId, tenantId))
        .returning();

      if (!updatedSettings) {
        throw new NotFoundException('Tenant settings not found');
      }

      this.invalidateTenantCache(tenant.clerkOrgId);
      return this.formatTenantContext(tenant, updatedSettings, auth);
    });
  }

  private async formatTenantContext(
    tenant: Tenant,
    settings: TenantSettings,
    auth: AuthContext,
  ): Promise<TenantContextResponse> {
    const canManageSafes = auth.permissions.has('safes:manage');
    const logoUrl = await this.storageService.getPresignedUrl(
      tenant.id,
      settings.logoObjectKey,
    );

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
        logoObjectKey: settings.logoObjectKey ?? null,
        logoUrl,
        timezone: settings.timezone,
        currencyCode: settings.currencyCode,
        currencyLabel: settings.currencyLabel,
        taxEnabled: settings.taxEnabled,
        taxRateBps: settings.taxRateBps,
        cardSafeEnabled: settings.cardSafeEnabled,
        openingCashBalance: canManageSafes ? settings.openingCashBalance : 0,
        openingWalletBalance: canManageSafes
          ? settings.openingWalletBalance
          : 0,
        openingCardBalance: canManageSafes ? settings.openingCardBalance : 0,
        printFormat: settings.printFormat as PrintFormat,
        openingStockDone: settings.openingStockDone,
        nextInvoiceSerial: settings.nextInvoiceSerial,
      },
    };
  }
}
