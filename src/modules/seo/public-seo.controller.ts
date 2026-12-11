import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { SeoService } from './seo.service.js';

@ApiTags('Public SEO (SKD Empire)')
@Controller('public/sites/:siteKey/seo')
export class PublicSeoController {
  constructor(private readonly seoService: SeoService) {}

  @Get()
  @ApiOperation({ summary: 'Get sanitized public SEO metadata for skd-empire' })
  @ApiParam({ name: 'siteKey', example: 'skd-empire' })
  getPublicSeo(@Param('siteKey') siteKey: string) {
    return this.seoService.getPublicSeo(siteKey);
  }
}
