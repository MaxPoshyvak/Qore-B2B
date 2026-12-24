import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from 'src/common/guards/jwt-auth.guard';
import { TenantGuard } from 'src/common/guards/tenant.guard';
import { Public } from 'src/common/decorators/public.decorator';
import { Throttle } from '@nestjs/throttler';
import {
    AvailabilitySlot,
    CancelledReservationResponse,
    CreatedReservationResponse,
    ReservationResponse,
    SuccessResponse,
    TableReservationNotice,
} from '@my-app/types';
import { SharedNetworkThrottle } from 'src/common/throttling/throttling';
import { ReservationsService } from './reservations.service';
import { CreateReservationDto } from './dto/create-reservation.dto';
import { UpdateReservationDto } from './dto/update-reservation.dto';
import { CancelReservationDto } from './dto/cancel-reservation.dto';

@Controller('reservations')
export class ReservationsController {
    constructor(private readonly reservationsService: ReservationsService) {}

    @Public()
    @Get('public/:slug/availability')
    @SharedNetworkThrottle()
    async getAvailability(
        @Param('slug') slug: string,
        @Query('date') date: string,
    ): Promise<SuccessResponse<AvailabilitySlot[]>> {
        const data = await this.reservationsService.getAvailability(slug, date);
        return { success: true, data };
    }

    @Public()
    @Post('public/:slug')
    @Throttle({ default: { limit: 10, ttl: 60000 } })
    async create(
        @Param('slug') slug: string,
        @Body() dto: CreateReservationDto,
    ): Promise<SuccessResponse<CreatedReservationResponse>> {
        const data = await this.reservationsService.createReservation(slug, dto);
        return { success: true, data };
    }

    @UseGuards(JwtAuthGuard, TenantGuard)
    @Get(':tenantId')
    async getByTenant(
        @Param('tenantId') tenantId: string,
    ): Promise<SuccessResponse<ReservationResponse[]>> {
        const data = await this.reservationsService.getReservations(tenantId);
        return { success: true, data };
    }

    @UseGuards(JwtAuthGuard, TenantGuard)
    @Patch(':tenantId/:id')
    async update(
        @Param('tenantId') tenantId: string,
        @Param('id') id: string,
        @Body() dto: UpdateReservationDto,
    ): Promise<SuccessResponse<ReservationResponse>> {
        const data = await this.reservationsService.updateReservation(tenantId, id, dto);
        return { success: true, data };
    }

    @Public()
    @Patch('public/cancel/:id')
    async cancel(
        @Param('id') id: string,
        @Body() dto: CancelReservationDto,
    ): Promise<SuccessResponse<CancelledReservationResponse>> {
        const data = await this.reservationsService.cancelReservation(id, dto.cancelToken);
        return { success: true, data };
    }

    @Public()
    @Get('public/:slug/table/:tableId/upcoming')
    @SharedNetworkThrottle()
    async getTableUpcoming(
        @Param('slug') slug: string,
        @Param('tableId') tableId: string,
    ): Promise<SuccessResponse<TableReservationNotice | null>> {
        const data = await this.reservationsService.getTableUpcomingReservation(slug, tableId);
        return { success: true, data };
    }
}
