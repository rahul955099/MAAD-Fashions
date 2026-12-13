import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import { CUSTOMER_CANCELLABLE_STATUSES } from '../orders/orders.service';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeBusinessHours } from './business-hours';
import type { UpdateStoreSettingsDto } from './settings.dto';
import { DEFAULT_ORDERS_PAUSED_MESSAGE, SETTINGS_ID } from './store-policies';

const EDITABLE_FIELDS = [
  'storeName',
  'storeDescription',
  'logoUrl',
  'contactEmail',
  'contactPhone',
  'addressLine1',
  'addressLine2',
  'city',
  'state',
  'pinCode',
  'country',
  'businessHours',
  'temporarilyClosed',
  'closureMessage',
  'acceptingOrders',
  'ordersPausedMessage',
] as const;
type EditableField = (typeof EDITABLE_FIELDS)[number];

const EMPTY_SETTINGS = {
  id: SETTINGS_ID,
  storeName: null,
  storeDescription: null,
  logoUrl: null,
  contactEmail: null,
  contactPhone: null,
  addressLine1: null,
  addressLine2: null,
  city: null,
  state: null,
  pinCode: null,
  country: null,
  businessHours: null,
  temporarilyClosed: false,
  closureMessage: null,
  acceptingOrders: true,
  ordersPausedMessage: null,
  updatedById: null,
  createdAt: null,
  updatedAt: null,
};

/**
 * Store settings: one database row (id = 1, enforced by a CHECK constraint).
 * Editing requires system_settings.manage, which only the Super Admin holds.
 */
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  private async current() {
    return (
      (await this.prisma.storeSettings.findUnique({
        where: { id: SETTINGS_ID },
      })) ?? EMPTY_SETTINGS
    );
  }

  /** Facts the settings page shows read-only (rules that live in code). */
  static policies() {
    return {
      paymentMethods: ['COD'],
      onlinePayments:
        'Not available: no payment gateway is integrated. Cash on Delivery is the only payment method.',
      deliveryCharge: {
        configured: false,
        note: 'No delivery charge is configured. Checkout total = item subtotal (no shipping fee, tax or discount).',
      },
      customerCancellableStatuses: [...CUSTOMER_CANCELLABLE_STATUSES],
      defaultLowStockThreshold: 5,
      timezone: 'Asia/Kolkata',
    };
  }

  async getAdmin() {
    const settings = await this.current();
    const updatedBy = settings.updatedById
      ? await this.prisma.user.findUnique({
          where: { id: settings.updatedById },
          select: { id: true, name: true },
        })
      : null;
    return {
      settings: { ...settings, updatedBy },
      policies: SettingsService.policies(),
    };
  }

  /** Public, safe subset for the storefront (no internal fields). */
  async getPublic() {
    const s = await this.current();
    return {
      storeName: s.storeName,
      storeDescription: s.storeDescription,
      logoUrl: s.logoUrl,
      contactEmail: s.contactEmail,
      contactPhone: s.contactPhone,
      addressLine1: s.addressLine1,
      addressLine2: s.addressLine2,
      city: s.city,
      state: s.state,
      pinCode: s.pinCode,
      country: s.country,
      businessHours: s.businessHours,
      temporarilyClosed: s.temporarilyClosed,
      closureMessage: s.temporarilyClosed ? s.closureMessage : null,
      acceptingOrders: s.acceptingOrders,
      ordersPausedMessage: s.acceptingOrders
        ? null
        : (s.ordersPausedMessage ?? DEFAULT_ORDERS_PAUSED_MESSAGE),
      paymentMethods: ['COD'],
    };
  }

  async update(
    actorId: number,
    dto: UpdateStoreSettingsDto,
    ipAddress?: string,
  ) {
    const data: Partial<Record<EditableField, unknown>> = {};
    for (const field of EDITABLE_FIELDS) {
      if (dto[field] !== undefined) data[field] = dto[field];
    }
    if ('businessHours' in data) {
      data.businessHours = normalizeBusinessHours(data.businessHours);
    }
    if (Object.keys(data).length === 0) {
      throw new BadRequestException('Nothing to update.');
    }

    await this.prisma.$transaction(async (tx) => {
      const before =
        (await tx.storeSettings.findUnique({ where: { id: SETTINGS_ID } })) ??
        EMPTY_SETTINGS;

      const changes: Record<string, { from: unknown; to: unknown }> = {};
      for (const [field, value] of Object.entries(data)) {
        let previous = (before as Record<string, unknown>)[field];
        // JSONB does not keep key order: compare stored hours in canonical form.
        if (field === 'businessHours' && previous) {
          previous = normalizeBusinessHours(previous);
        }
        if (
          JSON.stringify(previous ?? null) !== JSON.stringify(value ?? null)
        ) {
          changes[field] = { from: previous ?? null, to: value ?? null };
        }
      }
      if (Object.keys(changes).length === 0) return;

      const write = {
        ...data,
        businessHours:
          'businessHours' in data
            ? data.businessHours === null
              ? Prisma.DbNull
              : data.businessHours
            : undefined,
        updatedById: actorId,
      } as Prisma.StoreSettingsUncheckedUpdateInput;

      await tx.storeSettings.upsert({
        where: { id: SETTINGS_ID },
        update: write,
        create: {
          ...(write as Prisma.StoreSettingsUncheckedCreateInput),
          id: SETTINGS_ID,
        },
      });
      // Settings contain no secrets; before/after values are safe to log.
      await tx.adminActivityLog.create({
        data: {
          actorId,
          action: 'STORE_SETTINGS_UPDATED',
          targetType: 'StoreSettings',
          targetId: String(SETTINGS_ID),
          details: { changes } as Prisma.InputJsonValue,
          ipAddress: ipAddress?.slice(0, 64) ?? null,
        },
      });
    });

    return this.getAdmin();
  }
}
