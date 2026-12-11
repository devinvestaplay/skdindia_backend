import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedAdmin, ResolvedSiteContext } from '../auth/auth.types.js';
import { CurrentAdmin } from '../auth/decorators/current-admin.decorator.js';
import { CurrentSite } from '../auth/decorators/current-site.decorator.js';
import { RequireSiteAccess } from '../auth/decorators/require-site-access.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { SiteAccessGuard } from '../auth/guards/site-access.guard.js';
import {
  CreateTestimonialDto,
  ListTestimonialsQueryDto,
  ReorderTestimonialsDto,
  UpdateTestimonialDto,
} from './dto/testimonials.dto.js';
import { TestimonialsService } from './testimonials.service.js';

@ApiTags('Admin Testimonials (SKD Empire)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Site-Key', required: false, example: 'skd-empire' })
@ApiQuery({ name: 'site', required: false, example: 'skd-empire' })
@Controller('admin/testimonials')
@UseGuards(JwtAuthGuard, SiteAccessGuard)
export class TestimonialsController {
  constructor(private readonly testimonialsService: TestimonialsService) {}

  @Get()
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'List testimonials with summary counts, filters, and pagination' })
  listTestimonials(
    @CurrentSite() site: ResolvedSiteContext,
    @Query() query: ListTestimonialsQueryDto,
  ) {
    return this.testimonialsService.listTestimonials(site, query);
  }

  @Post()
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Create a new draft testimonial' })
  createTestimonial(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Body() dto: CreateTestimonialDto,
  ) {
    return this.testimonialsService.createTestimonial(site, admin.id, dto);
  }

  @Put('reorder')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Update display order for testimonials' })
  reorderTestimonials(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Body() dto: ReorderTestimonialsDto,
  ) {
    return this.testimonialsService.reorderTestimonials(site, admin.id, dto);
  }

  @Get(':id')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get testimonial detail' })
  getTestimonial(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.testimonialsService.getTestimonial(site, id);
  }

  @Patch(':id')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Update testimonial fields' })
  updateTestimonial(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateTestimonialDto,
  ) {
    return this.testimonialsService.updateTestimonial(site, admin.id, id, dto);
  }

  @Post(':id/publish')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Publish a testimonial (requires consentGiven)' })
  publishTestimonial(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.testimonialsService.publishTestimonial(site, admin.id, id);
  }

  @Post(':id/unpublish')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Unpublish a testimonial back to DRAFT' })
  unpublishTestimonial(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.testimonialsService.unpublishTestimonial(site, admin.id, id);
  }

  @Post(':id/archive')
  @RequireSiteAccess('ADMIN')
  @ApiOperation({ summary: 'Archive a testimonial' })
  archiveTestimonial(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.testimonialsService.archiveTestimonial(site, admin.id, id);
  }
}
