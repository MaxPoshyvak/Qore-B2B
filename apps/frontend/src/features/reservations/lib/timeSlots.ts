import type { BookingHours } from '@my-app/types';

const pad = (value: number) => String(value).padStart(2, '0');

/** Times from opening to closing. Past midnight they continue as 00:00, 00:15 and so on. */
export function generateTimeSlots({ openMinutes, closeMinutes }: BookingHours, stepMinutes = 30): string[] {
    const slots: string[] = [];
    for (let minutes = openMinutes; minutes < closeMinutes; minutes += stepMinutes) {
        slots.push(`${pad(Math.floor(minutes / 60) % 24)}:${pad(minutes % 60)}`);
    }
    return slots;
}

/** The moment of a slot. A time before opening belongs to the night after the chosen date. */
export function getSlotDate(date: string, time: string, { openMinutes }: BookingHours): Date {
    const [year, month, day] = date.split('-').map(Number);
    const [hours, minutes] = time.split(':').map(Number);
    const isAfterMidnight = hours * 60 + minutes < openMinutes;
    return new Date(year, month - 1, day + (isAfterMidnight ? 1 : 0), hours, minutes);
}

/** ISO string with the local UTC offset, so the server sees the time the guest picked. */
export function toLocalIsoString(date: Date): string {
    const offset = -date.getTimezoneOffset();
    const sign = offset < 0 ? '-' : '+';
    const day = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    const time = `${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
    return `${day}T${time}${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`;
}
