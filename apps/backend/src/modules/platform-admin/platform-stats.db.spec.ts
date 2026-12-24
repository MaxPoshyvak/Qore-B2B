import { hasTestDatabase } from '../../../test/test-env';
import 'reflect-metadata';
import { afterAll, beforeAll, describe, expect, it } from 'bun:test';
import type { Prisma } from '@my-app/database';
import type { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { PlatformAdminService } from './platform-admin.service';
import { SETUP_TIMEOUT_MS } from '../../../test/setup-timeout';

const run = Date.now().toString(36);
const path = `/stats-${run}`;

describe.skipIf(!hasTestDatabase)('platform traffic stats', () => {
    let prisma: PrismaService;
    let service: PlatformAdminService;

    beforeAll(async () => {
        prisma = new PrismaService();
        await prisma.$connect();
        service = new PlatformAdminService(prisma, {} as JwtService);
    }, SETUP_TIMEOUT_MS);

    afterAll(async () => {
        await prisma.platformTrafficLog.deleteMany({ where: { path: { startsWith: path } } });
        await prisma.$disconnect();
    });

    it('counts unique visitors in the database instead of loading them', async () => {
        const before = (await service.getStats()).traffic;
        const longAgo = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
        await prisma.platformTrafficLog.createMany({
            data: [
                // Enough views to put the page into the top routes.
                ...Array.from({ length: before.topRoutes[0]?.pageviews ?? 1 }, () => ({ path, visitorId: `${run}-a` })),
                { path, visitorId: `${run}-b` },
                { path, visitorId: `${run}-c`, createdAt: longAgo },
                { path: `${path}/other`, visitorId: `${run}-a` },
            ],
        });

        // Prisma models can not be spied on directly, so the service gets a client that records row reads.
        const rowReads: unknown[] = [];
        const log = {
            count: prisma.platformTrafficLog.count,
            groupBy: prisma.platformTrafficLog.groupBy,
            findMany: (args: Prisma.PlatformTrafficLogFindManyArgs) => {
                rowReads.push(args);
                return prisma.platformTrafficLog.findMany(args);
            },
        };
        const recording = new Proxy(prisma, {
            get: (target, key) => (key === 'platformTrafficLog' ? log : Reflect.get(target, key, target)),
        });
        const { traffic } = await new PlatformAdminService(recording, {} as JwtService).getStats();

        expect(traffic.uniqueVisitors - before.uniqueVisitors).toBe(3);
        expect(traffic.todayUniqueVisitors - before.todayUniqueVisitors).toBe(2);
        expect(traffic.activeVisitorsLast15m - before.activeVisitorsLast15m).toBe(2);
        expect(traffic.topRoutes.find((route) => route.path === path)?.uniqueVisitors).toBe(3);
        // Only the list of recent hits is read as rows.
        expect(rowReads).toEqual([{ orderBy: { createdAt: 'desc' }, take: 20 }]);
    });
});
