import { parseTimeToMinutes, zonedTimeToDate, type BookingHours } from '@my-app/types';

const pad = (value: number) => String(value).padStart(2, '0');

/** Times from opening to closing. Past midnight they continue as 00:00, 00:15 and so on. */
export function generateTimeSlots({ openMinutes, closeMinutes }: BookingHours, stepMinutes = 30): string[] {
    const slots: string[] = [];
    for (let minutes = openMinutes; minutes < closeMinutes; minutes += stepMinutes) {
        slots.push(`${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`);
    }
    return slots;
}

/** The moment of a slot by the venue's clock. A time before opening belongs to the night after the chosen date. */
export function getSlotDate(date: string, time: string, { openMinutes }: BookingHours, timeZone: string): Date {
    const minutes = parseTimeToMinutes(time) ?? openMinutes;
    return zonedTimeToDate(date, minutes < openMinutes ? minutes + 24 * 60 : minutes, timeZone);
}
