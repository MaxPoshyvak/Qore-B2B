import type { Prisma } from '@my-app/database';
import { addDays, DEFAULT_TIME_ZONE, zonedTimeToDate } from '@my-app/types';
import type { PrismaService } from 'src/modules/prisma/prisma.service';

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

export const isDateKey = (value: string): boolean => DATE_KEY.test(value);

export async function getVenueTimeZone(prisma: PrismaService, tenantId: string): Promise<string> {
    const settings = await prisma.tenantSettings.findUnique({ where: { tenantId }, select: { timezone: true } });
    return settings?.timezone ?? DEFAULT_TIME_ZONE;
}

/**
 * Filter for a period. A YYYY-MM-DD value means that whole day by the venue's clock,
 * anything else is an exact moment.
 */
export function getPeriodFilter(
    startDate: string | undefined,
    endDate: string | undefined,
    timeZone: string,
): Prisma.DateTimeFilter | undefined {
    if (!startDate && !endDate) return undefined;

    const filter: Prisma.DateTimeFilter = {};
    if (startDate) filter.gte = isDateKey(startDate) ? zonedTimeToDate(startDate, 0, timeZone) : new Date(startDate);
    if (endDate && isDateKey(endDate)) filter.lt = zonedTimeToDate(addDays(endDate, 1), 0, timeZone);
    else if (endDate) filter.lte = new Date(endDate);
    return filter;
}
