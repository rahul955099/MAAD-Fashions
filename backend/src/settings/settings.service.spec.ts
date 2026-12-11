import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { WEEK_DAYS, normalizeBusinessHours } from './business-hours';
import { UpdateStoreSettingsDto } from './settings.dto';
import { SettingsService } from './settings.service';

/** expect.objectContaining with a typed result (keeps lint type-safe). */
const partial = <T extends object>(value: T): T =>
  expect.objectContaining(value) as T;

const open = { closed: false, open: '10:00', close: '20:00' };
const week = () =>
  Object.fromEntries(WEEK_DAYS.map((day) => [day, { ...open }])) as Record<
    string,
    unknown
  >;

describe('business hours', () => {
  it('accepts a full week and normalizes closed days', () => {
    const days = week();
    days.SUN = { closed: true };
    const result = normalizeBusinessHours({ days });
    expect(result?.days.SUN).toEqual({ closed: true, open: null, close: null });
    expect(result?.days.MON).toEqual(open);
    expect(normalizeBusinessHours(null)).toBeNull();
  });

  it('rejects invalid times, missing days and extra keys', () => {
    const cases: unknown[] = [
      {
        days: {
          ...week(),
          MON: { closed: false, open: '20:00', close: '10:00' },
        },
      },
      {
        days: {
          ...week(),
          TUE: { closed: false, open: '9:00', close: '18:00' },
        },
      },
      {
        days: {
          ...week(),
          WED: { closed: false, open: '10:00', close: '24:00' },
        },
      },
      { days: { MON: open } },
      { days: { ...week(), HOLIDAY: open } },
      { days: week(), note: 'x' },
      { days: { ...week(), MON: { ...open, extra: 1 } } },
      { days: Object.fromEntries(WEEK_DAYS.map((d) => [d, { closed: true }])) },
      'always',
      [],
    ];
    for (const value of cases) {
      expect(() => normalizeBusinessHours(value)).toThrow(BadRequestException);
    }
  });
});

describe('UpdateStoreSettingsDto', () => {
  async function errors(body: object) {
    return validate(plainToInstance(UpdateStoreSettingsDto, body), {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
  }

  it('validates contact and address fields', async () => {
    expect(
      await errors({
        contactEmail: 'hello@example.com',
        contactPhone: '+91 98765 43210',
        pinCode: '500001',
        storeName: '',
      }),
    ).toHaveLength(0);
    expect(await errors({ contactEmail: 'not-an-email' })).not.toHaveLength(0);
    expect(await errors({ pinCode: '050001' })).not.toHaveLength(0);
    expect(await errors({ contactPhone: 'call me' })).not.toHaveLength(0);
    expect(await errors({ logoUrl: 'javascript:alert(1)' })).not.toHaveLength(
      0,
    );
    expect(await errors({ acceptingOrders: 'yes' })).not.toHaveLength(0);
    expect(await errors({ acceptingOrders: null })).not.toHaveLength(0);
  });

  it('rejects fields that are not settings (mass assignment)', async () => {
    expect(await errors({ updatedById: 1 })).not.toHaveLength(0);
    expect(await errors({ id: 2 })).not.toHaveLength(0);
    expect(await errors({ deliveryFee: 50 })).not.toHaveLength(0);
  });
});

describe('SettingsService', () => {
  function prismaMock(before: Record<string, unknown> | null) {
    const tx = {
      storeSettings: {
        findUnique: jest.fn().mockResolvedValue(before),
        upsert: jest.fn().mockResolvedValue({}),
      },
      adminActivityLog: { create: jest.fn().mockResolvedValue({}) },
    };
    return {
      tx,
      storeSettings: { findUnique: jest.fn().mockResolvedValue(before) },
      user: {
        findUnique: jest.fn().mockResolvedValue({ id: 1, name: 'Owner' }),
      },
      $transaction: jest.fn((fn: (t: typeof tx) => unknown) =>
        Promise.resolve(fn(tx)),
      ),
    };
  }

  const stored = {
    id: 1,
    storeName: null,
    city: 'Hyderabad',
    acceptingOrders: true,
    ordersPausedMessage: null,
    temporarilyClosed: false,
    closureMessage: null,
    businessHours: null,
    updatedById: null,
  };

  it('persists only changed fields and audits safe before/after values', async () => {
    const prisma = prismaMock(stored);
    await new SettingsService(prisma as never).update(
      1,
      { storeName: 'MAAD Fashions', city: 'Hyderabad', acceptingOrders: false },
      '192.0.2.1',
    );
    expect(prisma.tx.storeSettings.upsert).toHaveBeenCalledWith(
      partial({
        where: { id: 1 },
        update: partial({
          storeName: 'MAAD Fashions',
          acceptingOrders: false,
          updatedById: 1,
        }),
      }),
    );
    expect(prisma.tx.adminActivityLog.create).toHaveBeenCalledWith({
      data: partial({
        action: 'STORE_SETTINGS_UPDATED',
        details: {
          changes: {
            storeName: { from: null, to: 'MAAD Fashions' },
            acceptingOrders: { from: true, to: false },
          },
        },
      }),
    });
  });

  it('skips the write and the audit entry when nothing changed', async () => {
    const prisma = prismaMock(stored);
    await new SettingsService(prisma as never).update(1, { city: 'Hyderabad' });
    expect(prisma.tx.storeSettings.upsert).not.toHaveBeenCalled();
    expect(prisma.tx.adminActivityLog.create).not.toHaveBeenCalled();
    await expect(
      new SettingsService(prisma as never).update(1, {}),
    ).rejects.toThrow('Nothing to update');
  });

  it('public settings expose no internal fields and a default pause message', async () => {
    const prisma = prismaMock({
      ...stored,
      acceptingOrders: false,
      updatedById: 9,
    });
    const result = await new SettingsService(prisma as never).getPublic();
    expect(result).not.toHaveProperty('updatedById');
    expect(result).not.toHaveProperty('id');
    expect(result.acceptingOrders).toBe(false);
    expect(result.ordersPausedMessage).toMatch(/not accepting new orders/);
    expect(result.paymentMethods).toEqual(['COD']);
  });

  it('reports delivery charges as unconfigured and COD as the only method', () => {
    const policies = SettingsService.policies();
    expect(policies.deliveryCharge.configured).toBe(false);
    expect(policies.paymentMethods).toEqual(['COD']);
    expect(policies.customerCancellableStatuses).toEqual([
      'PENDING',
      'CONFIRMED',
    ]);
  });
});
