import '../../test/test-env';
import 'reflect-metadata';
import '@nestjs/core';
import { describe, expect, it } from 'bun:test';
import type { Type } from '@nestjs/common';
import { ORDER_HISTORY_MAX_LIMIT, orderHistoryQuerySchema } from '@my-app/types';
import { ZodValidationPipe } from 'nestjs-zod';
import { HappyHourController } from '../modules/happy-hour/happy-hour.controller';
import { OrdersController } from '../modules/orders/orders.controller';

/** Runs a body through the same global pipe as in main.ts, with the type the route declares. */
function validateBody(controller: Type, method: string, index: number, body: unknown) {
    const types = Reflect.getMetadata('design:paramtypes', controller.prototype, method) as Type[];
    return new ZodValidationPipe().transform(body, { type: 'body', metatype: types[index] });
}

const rule = {
    name: 'Evening',
    daysOfWeek: [5],
    startTime: '17:00',
    endTime: '19:00',
    discountType: 'PERCENTAGE',
    discountValue: 20,
};

describe('request validation', () => {
    it('accepts a correct happy hour rule', () => {
        expect(validateBody(HappyHourController, 'createRule', 1, rule)).toEqual(rule);
    });

    it.each([{ discountValue: -500 }, { startTime: '99:99' }])('rejects a wrong happy hour rule: %p', (change) => {
        expect(() => validateBody(HappyHourController, 'createRule', 1, { ...rule, ...change })).toThrow();
        expect(() => validateBody(HappyHourController, 'updateRule', 2, change)).toThrow();
    });

    it.each([
        ['updateStatus', 2],
        ['updateKdsStatus', 2],
    ])('rejects an unknown order status in %s', (method, index) => {
        expect(() => validateBody(OrdersController, method, index, { status: 'banana' })).toThrow();
        expect(validateBody(OrdersController, method, index, { status: 'ready' })).toEqual({ status: 'ready' });
    });

    it.each(['checkout', 'create'])('rejects an order without a cart in %s', (method) => {
        expect(() => validateBody(OrdersController, method, 0, {})).toThrow();
    });

    it('caps the size of the order history', () => {
        expect(orderHistoryQuerySchema.parse({}).limit).toBe(50);
        expect(orderHistoryQuerySchema.parse({ limit: '100' }).limit).toBe(100);
        expect(orderHistoryQuerySchema.parse({ limit: '1000000' }).limit).toBe(ORDER_HISTORY_MAX_LIMIT);
        expect(orderHistoryQuerySchema.safeParse({ limit: '-5' }).success).toBe(false);
    });
});
