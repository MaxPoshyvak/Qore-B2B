import { SharedNetworkThrottle } from 'src/common/throttling/throttling';
import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { CategoriesService } from '../services/categories.service';
import { Public } from 'src/common/decorators/public.decorator';
import { SuccessResponse } from '@my-app/types';
import type { PublicMenuResponseDTO } from '@my-app/types';

// Intentionally unguarded: venue guests only know the public `slug` and hold
// no auth token. The 404 path must stay indistinguishable from an unauthorized
// one, so there is no `@UseGuards(JwtAuthGuard)` here.
@Controller('menu/public')
export class PublicMenuController {
    constructor(private readonly categoriesService: CategoriesService) {}

    @Public()
    @Get(':slug')
    @SharedNetworkThrottle()
    getPublicMenu(@Param('slug') slug: string): Promise<SuccessResponse<PublicMenuResponseDTO>> {
        if (!slug) throw new NotFoundException('Venue not found');
        return this.categoriesService.getPublicMenuBySlug(slug);
    }
}
