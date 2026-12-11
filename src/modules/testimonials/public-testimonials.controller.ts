import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import { TestimonialsService } from './testimonials.service.js';

@ApiTags('Public Testimonials (SKD Empire)')
@Controller('public/sites/:siteKey/testimonials')
export class PublicTestimonialsController {
  constructor(private readonly testimonialsService: TestimonialsService) {}

  @Get()
  @ApiOperation({ summary: 'List published testimonials for skd-empire' })
  @ApiParam({ name: 'siteKey', example: 'skd-empire' })
  @ApiQuery({ name: 'projectSlug', required: false })
  getPublicTestimonials(
    @Param('siteKey') siteKey: string,
    @Query('projectSlug') projectSlug?: string,
  ) {
    return this.testimonialsService.getPublicTestimonials(siteKey, projectSlug);
  }
}
