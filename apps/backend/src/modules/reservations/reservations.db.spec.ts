import { hasTestDatabase } from '../../../test/test-env';
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import { createReservationSchema } from '@my-app/types';
import { PrismaService } from '../prisma/prisma.service';
import { TenantsService } from '../tenants/tenants.service';
import { ReservationsService } from './reservations.service';
import { SETUP_TIMEOUT_MS } from '../../../test/setup-timeout';

const run = Date.now().toString(36);
const OPEN_DAY = { isOpen: true, openTime: '10:00', closeTime: '22:00' };
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const everyDay = (day: object) => Object.fromEntries(DAYS.map((key) => [key, day]));

/** `days` from now at a wall-clock time, seen from a venue two hours ahead of UTC (`Etc/GMT-2`). */
const at = (days: number, time: string) =>
    `${new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)}T${time}:00+02:00`;

describe.skipIf(!hasTestDatabase)('reservations', () => {
    let prisma: PrismaService;
    let service: ReservationsService;
    let ownerId: string;
    let count = 0;

    async function createVenue(workingHours: object = everyDay(OPEN_DAY), capacity = 10, timezone = 'Etc/GMT-2') {
        const slug = `res-${run}-${count++}`;
        const tenant = await prisma.tenant.create({
            data: {
                name: 'Test',
                slug,
                ownerId,
                settings: { create: { workingHours, timezone } },
                tables: { create: { name: 'T1', capacity } },
            },
            include: { tables: true },
        });
        return { slug, tenant, table: tenant.tables[0] };
    }

    const book = (slug: string, reservedAt: string, guestsCount = 2) =>
        service.createReservation(slug, { guestName: 'Ann', guestPhone: '+380000000', guestsCount, reservedAt });

    beforeAll(async () => {
        prisma = new PrismaService();
        await prisma.$connect();
        service = new ReservationsService(prisma);
        ownerId = (await prisma.user.create({ data: { email: `res-${run}@example.com` } })).id;
    }, SETUP_TIMEOUT_MS);

    afterAll(() => prisma.$disconnect());

    it('tells strangers only when the table is taken', async () => {
        const { slug, tenant, table } = await createVenue();
        const reservedAt = new Date(Date.now() + 20 * 60_000);
        await prisma.reservation.create({
            data: {
                tenantId: tenant.id,
                tableId: table.id,
                guestName: 'Ann',
                guestPhone: '+380000000',
                guestsCount: 2,
                notes: 'Allergy',
                reservedAt,
            },
        });

        expect(await service.getTableUpcomingReservation(slug, table.id)).toEqual({
            reservedAt: reservedAt.toISOString(),
        });
    });

    it('lets only the guest who booked cancel', async () => {
        const { slug } = await createVenue();
        const mine = await book(slug, at(3, '19:00'));
        const other = await book(slug, at(3, '20:00'));

        await expect(service.cancelReservation(mine.id, 'guess')).rejects.toThrow('not found');
        await expect(service.cancelReservation(mine.id, other.cancelToken)).rejects.toThrow('not found');
        expect(await service.cancelReservation(mine.id, mine.cancelToken)).toEqual({
            id: mine.id,
            status: 'cancelled',
        });
    });

    it('rejects past, too distant and oversized reservations', async () => {
        const { slug } = await createVenue(undefined, 100);

        await expect(book(slug, at(-2, '19:00'))).rejects.toThrow('future');
        await expect(book(slug, at(400, '19:00'))).rejects.toThrow('one year');
        await expect(book(slug, at(3, '19:00'), 13)).rejects.toThrow('limited to 12 guests');
    });

    it('rejects times when the venue is closed', async () => {
        const { slug } = await createVenue();
        const closed = await createVenue(everyDay({ isOpen: false }));

        await expect(book(slug, at(3, '03:00'))).rejects.toThrow('closed');
        await expect(book(slug, at(3, '22:00'))).rejects.toThrow('closed');
        await expect(book(closed.slug, at(3, '19:00'))).rejects.toThrow('closed');
        expect((await book(slug, at(3, '21:45'))).status).toBe('pending');
    });

    it('supports closing at or after midnight, both hour formats and missing hours', async () => {
        const midnight = await createVenue(everyDay({ isOpen: true, open: '18:00', close: '00:00' }));
        const night = await createVenue(everyDay({ isOpen: true, openTime: '18:00', closeTime: '02:00' }));
        const unset = await createVenue({});

        await book(midnight.slug, at(3, '23:30'));
        await expect(book(midnight.slug, at(3, '00:30'))).rejects.toThrow('closed');
        await book(night.slug, at(3, '01:30'));
        await expect(book(night.slug, at(3, '02:00'))).rejects.toThrow('closed');
        await book(unset.slug, at(3, '10:00'));
        await expect(book(unset.slug, at(3, '09:45'))).rejects.toThrow('closed');
    });

    it('checks the hours and lists the slots by the clock of the venue', async () => {
        const { slug } = await createVenue(undefined, 4, 'Asia/Tokyo');
        const date = at(3, '19:00').slice(0, 10);

        // 19:00 for a guest whose phone shows UTC+2 is 02:00 in Tokyo.
        await expect(book(slug, at(3, '19:00'))).rejects.toThrow('closed');
        await book(slug, `${date}T19:00:00+09:00`, 4);

        const slots = await service.getAvailability(slug, date);
        expect(slots[0].time).toBe('10:00');
        expect(slots.at(-1)!.time).toBe('21:30');
        expect(slots.filter((slot) => !slot.available).map((slot) => slot.time)).toEqual(['19:00']);
        await expect(service.getAvailability(slug, '2026-02-31')).rejects.toThrow('Invalid date');
    });

    it('never sells the same seats twice', async () => {
        const { slug } = await createVenue(undefined, 4);

        const results = await Promise.allSettled(Array.from({ length: 6 }, () => book(slug, at(3, '19:00'))));

        expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
        expect((await book(slug, at(3, '19:30'))).status).toBe('pending');
    });

    it('does not assign a table of another venue', async () => {
        const { slug, tenant } = await createVenue();
        const other = await createVenue();
        const { id } = await book(slug, at(3, '19:00'));

        await expect(service.updateReservation(tenant.id, id, { tableId: other.table.id })).rejects.toThrow(
            'does not belong',
        );
    });

    it('lets only a verified owner create a venue', async () => {
        const tenants = new TenantsService(prisma);
        const user = await prisma.user.create({ data: { email: `new-${run}@example.com` } });
        const dto = { name: 'New', slug: `new-${run}` };

        await expect(tenants.createTenant(dto, user.id)).rejects.toThrow('verify your email');
        await prisma.user.update({ where: { id: user.id }, data: { isEmailVerified: true } });
        expect((await tenants.createTenant(dto, user.id)).success).toBe(true);
    });
});

it('requires the guest’s UTC offset', () => {
    const base = { guestName: 'Ann', guestPhone: '1', guestsCount: 2 };

    expect(createReservationSchema.safeParse({ ...base, reservedAt: at(1, '19:00') }).success).toBe(true);
    expect(createReservationSchema.safeParse({ ...base, reservedAt: '2026-12-25T19:00:00Z' }).success).toBe(false);
    expect(createReservationSchema.safeParse({ ...base, reservedAt: '2026-13-45T99:00:00+02:00' }).success).toBe(false);
});
