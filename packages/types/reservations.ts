import { z } from 'zod';
import { normalizeWorkingHours, parseTimeToMinutes, WEEKDAYS } from './opening-hours';
import { getZonedTime } from './time';

export const RESERVATION_STATUSES = ['pending', 'confirmed', 'completed', 'cancelled'] as const;
export type ReservationStatusType = (typeof RESERVATION_STATUSES)[number];

/** ISO date and time with a numeric UTC offset, e.g. `2026-12-25T19:00:00+02:00`. */
const LOCAL_DATE_TIME_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?[+-]\d{2}:\d{2}$/;

export const DEFAULT_MAX_GUESTS_PER_RESERVATION = 12;

export const createReservationSchema = z.object({
    guestName: z.string().trim().min(1, 'Guest name is required').max(100, 'Name is too long'),
    guestPhone: z.string().trim().min(1, 'Phone number is required').max(32, 'Phone number is too long'),
    guestsCount: z.number().int().min(1, 'At least 1 guest').max(50, 'Too many guests for one reservation'),
    // The offset is required, so the time always means one exact moment.
    reservedAt: z
        .string()
        .regex(LOCAL_DATE_TIME_PATTERN, 'Reservation time must include a UTC offset')
        .refine((v) => !Number.isNaN(Date.parse(v)), 'Invalid reservation date/time'),
    notes: z.string().max(500, 'Notes are too long').optional(),
});

export type CreateReservationDto = z.infer<typeof createReservationSchema>;

export const updateReservationSchema = z.object({
    status: z.enum(RESERVATION_STATUSES).optional(),
    tableId: z.string().nullable().optional(),
});

export type UpdateReservationDto = z.infer<typeof updateReservationSchema>;

export interface ReservationResponse {
    id: string;
    tenantId: string;
    tableId: string | null;
    guestName: string;
    guestPhone: string;
    guestsCount: number;
    reservedAt: string;
    status: ReservationStatusType;
    notes: string | null;
    createdAt: string;
}

/** Returned only to the guest who made the reservation; the token lets them cancel it. */
export interface CreatedReservationResponse extends ReservationResponse {
    cancelToken: string;
}

export const cancelReservationSchema = z.object({
    cancelToken: z.string().min(1, 'Cancellation token is required'),
});

export type CancelReservationDto = z.infer<typeof cancelReservationSchema>;

export type CancelledReservationResponse = Pick<ReservationResponse, 'id' | 'status'>;

/** What anyone at the table may know about its next reservation: the time, never the guest. */
export type TableReservationNotice = Pick<ReservationResponse, 'reservedAt'>;

export interface AvailabilitySlot {
    time: string;
    available: boolean;
    remaining: number;
}

export const bookingFormSchema = z.object({
    date: z.string().min(1, 'Please select a date'),
    time: z.string().min(1, 'Please select a time slot'),
    guestsCount: createReservationSchema.shape.guestsCount,
    guestName: createReservationSchema.shape.guestName,
    guestPhone: createReservationSchema.shape.guestPhone,
    notes: createReservationSchema.shape.notes,
});

export type BookingFormValues = z.infer<typeof bookingFormSchema>;

/* ------------------------------------------------------------------ */
/*  Bookable hours                                                    */
/* ------------------------------------------------------------------ */

const MINUTES_PER_DAY = 24 * 60;
const DEFAULT_OPEN_MINUTES = 10 * 60;
const DEFAULT_CLOSE_MINUTES = 22 * 60;

/** Minutes from midnight. `closeMinutes` is above 1440 when the venue closes after midnight. */
export interface BookingHours {
    openMinutes: number;
    closeMinutes: number;
}

/**
 * Bookable hours of one weekday (0 = Sunday), or null when the venue is closed.
 * Days without configured hours use 10:00-22:00.
 */
export function getBookingHours(workingHours: unknown, weekday: number): BookingHours | null {
    const day = normalizeWorkingHours(workingHours)[WEEKDAYS[weekday]];
    if (day?.isOpen === false) return null;

    const openMinutes = parseTimeToMinutes(day?.openTime) ?? DEFAULT_OPEN_MINUTES;
    const closeMinutes = parseTimeToMinutes(day?.closeTime) ?? DEFAULT_CLOSE_MINUTES;

    return {
        openMinutes,
        closeMinutes: closeMinutes > openMinutes ? closeMinutes : closeMinutes + MINUTES_PER_DAY,
    };
}

/**
 * Finds the opening period a reservation falls into, by the venue's own clock. After
 * midnight it may still belong to the previous evening. Returns null when the venue is
 * closed at that time.
 */
export function findBookingPeriod(
    workingHours: unknown,
    reservedAt: Date,
    timeZone: string,
): (BookingHours & { minutes: number }) | null {
    const { weekday, minutes } = getZonedTime(reservedAt, timeZone);

    const candidates = [
        { hours: getBookingHours(workingHours, weekday), minutes },
        { hours: getBookingHours(workingHours, (weekday + 6) % 7), minutes: minutes + MINUTES_PER_DAY },
    ];

    for (const { hours, minutes: at } of candidates) {
        if (hours && at >= hours.openMinutes && at < hours.closeMinutes) return { ...hours, minutes: at };
    }
    return null;
}
