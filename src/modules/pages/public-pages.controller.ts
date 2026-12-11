import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { PagesService } from './pages.service.js';

@ApiTags('Public Pages (SKD Empire)')
@Controller('public/sites/:siteKey/pages')
export class PublicPagesController {
  constructor(private readonly pagesService: PagesService) {}

  @Get(':pageKey')
  @ApiOperation({ summary: 'Get published page sections for skd-empire' })
  @ApiParam({ name: 'siteKey', example: 'skd-empire' })
  @ApiParam({ name: 'pageKey', example: 'home' })
  getPublicPage(
    @Param('siteKey') siteKey: string,
    @Param('pageKey') pageKey: string,
  ) {
    return this.pagesService.getPublicPage(siteKey, pageKey);
  }
}
