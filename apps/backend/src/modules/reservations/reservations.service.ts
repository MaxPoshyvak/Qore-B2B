import { createHmac, timingSafeEqual } from 'crypto';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Reservation, ReservationStatus } from '@my-app/database';
import { PrismaService } from 'src/modules/prisma/prisma.service';
import { env } from '../../config/env';
import {
    AvailabilitySlot,
    CancelledReservationResponse,
    CreatedReservationResponse,
    CreateReservationDto,
    DEFAULT_MAX_GUESTS_PER_RESERVATION,
    findBookingPeriod,
    getBookingHours,
    ReservationResponse,
    ReservationStatusType,
    TableReservationNotice,
    UpdateReservationDto,
} from '@my-app/types';

const DEFAULT_VENUE_CAPACITY = 20;
const DEFAULT_STEP_MINUTES = 30;
const MAX_DAYS_AHEAD = 365;
const MINUTE_MS = 60_000;

const INACTIVE_STATUSES = [ReservationStatus.cancelled, ReservationStatus.completed];

@Injectable()
export class ReservationsService {
    constructor(private readonly prisma: PrismaService) {}

    /**
     * Returns the bookable time slots for a venue on a given date. Each slot carries
     * its remaining guest capacity (total venue capacity minus already-booked guests
     * whose reservation lands inside that slot window).
     */
    async getAvailability(slug: string, date: string): Promise<AvailabilitySlot[]> {
        const tenant = await this.prisma.tenant.findUnique({
            where: { slug },
            include: { settings: true, tables: true },
        });

        if (!tenant) {
            throw new NotFoundException('Venue not found');
        }

        const requestedDate = this.parseDate(date);
        if (!requestedDate) {
            throw new BadRequestException('Invalid date format. Expected YYYY-MM-DD');
        }

        const hours = getBookingHours(tenant.settings?.workingHours, requestedDate.getDay());
        if (!hours) {
            return [];
        }

        const capacity = this.getCapacity(tenant.tables);
        const step = tenant.settings?.reservationStepMinutes ?? DEFAULT_STEP_MINUTES;

        const open = new Date(requestedDate);
        open.setHours(0, hours.openMinutes, 0, 0);
        const close = new Date(requestedDate);
        close.setHours(0, hours.closeMinutes, 0, 0);

        const slots: Date[] = [];
        const cursor = new Date(open);
        while (cursor < close) {
            slots.push(new Date(cursor));
            cursor.setMinutes(cursor.getMinutes() + step);
        }

        const existing = await this.prisma.reservation.findMany({
            where: {
                tenantId: tenant.id,
                reservedAt: { gte: open, lt: close },
                status: { notIn: INACTIVE_STATUSES },
            },
            select: { reservedAt: true, guestsCount: true },
        });

        return slots.map((slotStart) => {
            const slotEnd = new Date(slotStart);
            slotEnd.setMinutes(slotEnd.getMinutes() + step);

            const booked = existing.reduce((sum, r) => {
                const t = r.reservedAt.getTime();
                return t >= slotStart.getTime() && t < slotEnd.getTime() ? sum + r.guestsCount : sum;
            }, 0);

            const remaining = Math.max(0, capacity - booked);

            return {
                time: this.formatTime(slotStart),
                available: remaining > 0,
                remaining,
            };
        });
    }

    async createReservation(slug: string, dto: CreateReservationDto): Promise<CreatedReservationResponse> {
        const tenant = await this.prisma.tenant.findUnique({
            where: { slug },
            include: { settings: true, tables: true },
        });

        if (!tenant) {
            throw new NotFoundException('Venue not found');
        }

        const reservedAt = new Date(dto.reservedAt);
        const now = Date.now();
        if (reservedAt.getTime() < now) {
            throw new BadRequestException('Please choose a time in the future');
        }
        if (reservedAt.getTime() > now + MAX_DAYS_AHEAD * 24 * 60 * MINUTE_MS) {
            throw new BadRequestException('Reservations can be made up to one year ahead');
        }

        const maxGuests = tenant.settings?.maxGuestsPerReservation ?? DEFAULT_MAX_GUESTS_PER_RESERVATION;
        if (dto.guestsCount > maxGuests) {
            throw new BadRequestException(
                `Online reservations are limited to ${maxGuests} guests. Please contact the venue for larger groups.`,
            );
        }

        const period = findBookingPeriod(tenant.settings?.workingHours, dto.reservedAt);
        if (!period) {
            throw new BadRequestException('The venue is closed at this time. Please choose another time.');
        }

        const step = tenant.settings?.reservationStepMinutes ?? DEFAULT_STEP_MINUTES;
        const minutesIntoSlot = (period.minutes - period.openMinutes) % step;
        const slotStart = new Date(reservedAt.getTime() - minutesIntoSlot * MINUTE_MS);
        const slotEnd = new Date(slotStart.getTime() + step * MINUTE_MS);

        const created = await this.prisma.$transaction(async (tx) => {
            // Bookings of one venue wait for each other, so the last seats can't be sold twice.
            await tx.$queryRaw`SELECT "id" FROM "Tenant" WHERE "id" = ${tenant.id} FOR NO KEY UPDATE`;

            const booked = await tx.reservation.aggregate({
                where: {
                    tenantId: tenant.id,
                    reservedAt: { gte: slotStart, lt: slotEnd },
                    status: { notIn: INACTIVE_STATUSES },
                },
                _sum: { guestsCount: true },
            });
            if ((booked._sum.guestsCount ?? 0) + dto.guestsCount > this.getCapacity(tenant.tables)) {
                throw new ConflictException('Not enough free seats at this time. Please choose another time.');
            }

            return tx.reservation.create({
                data: {
                    tenantId: tenant.id,
                    tableId: null,
                    guestName: dto.guestName,
                    guestPhone: dto.guestPhone,
                    guestsCount: dto.guestsCount,
                    reservedAt,
                    notes: dto.notes ?? null,
                    status: ReservationStatus.pending,
                },
            });
        });

        return { ...this.serialize(created), cancelToken: this.createCancelToken(created.id) };
    }

    async getReservations(tenantId: string): Promise<ReservationResponse[]> {
        const reservations = await this.prisma.reservation.findMany({
            where: { tenantId },
            orderBy: { reservedAt: 'asc' },
        });

        return reservations.map((r) => this.serialize(r));
    }

    async updateReservation(
        tenantId: string,
        id: string,
        dto: UpdateReservationDto,
    ): Promise<ReservationResponse> {
        const existing = await this.prisma.reservation.findUnique({ where: { id } });

        if (!existing) {
            throw new NotFoundException('Reservation not found');
        }

        if (existing.tenantId !== tenantId) {
            throw new BadRequestException('Reservation does not belong to this venue');
        }

        if (dto.tableId) {
            const table = await this.prisma.table.findFirst({
                where: { id: dto.tableId, tenantId },
                select: { id: true },
            });
            if (!table) {
                throw new BadRequestException('Table does not belong to this venue');
            }
        }

        const data: Prisma.ReservationUpdateInput = {};
        if (dto.status) {
            data.status = dto.status as ReservationStatus;
        }
        if (dto.tableId !== undefined) {
            data.tableId = dto.tableId;
        }

        const updated = await this.prisma.reservation.update({ where: { id }, data });

        return this.serialize(updated);
    }

    /** Cancels a reservation for the guest who made it, proven by the token from the booking response. */
    async cancelReservation(id: string, cancelToken: string): Promise<CancelledReservationResponse> {
        if (!this.isValidCancelToken(id, cancelToken)) {
            throw new NotFoundException('Reservation not found');
        }

        const cancelled = await this.prisma.reservation.updateMany({
            where: { id, status: { not: ReservationStatus.completed } },
            data: { status: ReservationStatus.cancelled },
        });
        if (cancelled.count === 0) {
            throw new BadRequestException('This reservation can no longer be cancelled');
        }

        return { id, status: ReservationStatus.cancelled };
    }

    /**
     * Public lookup used by the guest menu page when a table QR is scanned. Returns the
     * soonest reservation assigned to that specific table within the next 45 minutes
     * (so the menu can warn a guest the table is about to be claimed), or null.
     * Anyone can call it, so it must never return who made the reservation.
     */
    async getTableUpcomingReservation(slug: string, tableId: string): Promise<TableReservationNotice | null> {
        const tenant = await this.prisma.tenant.findUnique({ where: { slug } });

        if (!tenant) {
            throw new NotFoundException('Venue not found');
        }

        const now = new Date();
        const horizon = new Date(now.getTime() + 45 * 60 * 1000);

        const reservation = await this.prisma.reservation.findFirst({
            where: {
                tenantId: tenant.id,
                tableId,
                status: { notIn: INACTIVE_STATUSES },
                reservedAt: { gte: now, lte: horizon },
            },
            orderBy: { reservedAt: 'asc' },
            select: { reservedAt: true },
        });

        return reservation ? { reservedAt: reservation.reservedAt.toISOString() } : null;
    }

    private getCapacity(tables: { capacity: number }[]): number {
        return tables.reduce((sum, table) => sum + table.capacity, 0) || DEFAULT_VENUE_CAPACITY;
    }

    private createCancelToken(reservationId: string): string {
        return createHmac('sha256', env.JWT_SECRET).update(`reservation-cancel:${reservationId}`).digest('base64url');
    }

    private isValidCancelToken(reservationId: string, token: string): boolean {
        const expected = Buffer.from(this.createCancelToken(reservationId));
        const received = Buffer.from(token);
        return expected.length === received.length && timingSafeEqual(expected, received);
    }

    private parseDate(value: string): Date | null {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
        const parsed = new Date(`${value}T00:00:00`);
        return Number.isNaN(parsed.getTime()) ? null : parsed;
    }

    private formatTime(date: Date): string {
        const h = String(date.getHours()).padStart(2, '0');
        const m = String(date.getMinutes()).padStart(2, '0');
        return `${h}:${m}`;
    }

    private serialize(r: Reservation): ReservationResponse {
        return {
            id: r.id,
            tenantId: r.tenantId,
            tableId: r.tableId,
            guestName: r.guestName,
            guestPhone: r.guestPhone,
            guestsCount: r.guestsCount,
            reservedAt: r.reservedAt.toISOString(),
            status: r.status as ReservationStatusType,
            notes: r.notes,
            createdAt: r.createdAt.toISOString(),
        };
    }
}
