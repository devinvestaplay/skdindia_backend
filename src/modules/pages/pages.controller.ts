import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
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
  PublishPageDto,
  RestorePageRevisionDto,
  UpdatePageSectionDto,
} from './dto/pages.dto.js';
import { PagesService } from './pages.service.js';

@ApiTags('Admin Pages (SKD Empire)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Site-Key', required: false, example: 'skd-empire' })
@ApiQuery({ name: 'site', required: false, example: 'skd-empire' })
@Controller('admin/pages')
@UseGuards(JwtAuthGuard, SiteAccessGuard)
export class PagesController {
  constructor(private readonly pagesService: PagesService) {}

  @Get()
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'List controlled pages for SKD Empire' })
  listPages(@CurrentSite() site: ResolvedSiteContext) {
    return this.pagesService.listPages(site);
  }

  @Post('import')
  @RequireSiteAccess('ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Idempotently import missing initial pages/sections (supports dryRun)' })
  importInitial(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Body() body?: { dryRun?: boolean },
  ) {
    return this.pagesService.importInitialPages(site.id, {
      dryRun: Boolean(body?.dryRun),
      actorId: admin.id,
    });
  }

  @Get(':pageKey')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get controlled page detail with draft sections' })
  getPage(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('pageKey') pageKey: string,
  ) {
    return this.pagesService.getPage(site, pageKey);
  }

  @Get(':pageKey/preview')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get authenticated draft preview snapshot for a page' })
  getPreview(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('pageKey') pageKey: string,
  ) {
    return this.pagesService.getPreviewPage(site, pageKey);
  }

  @Patch(':pageKey/sections/:sectionKey')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Save draft edits to a controlled page section' })
  updateSection(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('pageKey') pageKey: string,
    @Param('sectionKey') sectionKey: string,
    @Body() dto: UpdatePageSectionDto,
  ) {
    return this.pagesService.updateSection(site, admin.id, pageKey, sectionKey, dto);
  }

  @Post(':pageKey/publish')
  @RequireSiteAccess('ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Publish current page draft and create an immutable revision' })
  publishPage(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('pageKey') pageKey: string,
    @Body() dto: PublishPageDto,
  ) {
    return this.pagesService.publishPage(site, admin.id, pageKey, dto);
  }

  @Get(':pageKey/revisions')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'List immutable revision history for a page' })
  getRevisions(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('pageKey') pageKey: string,
  ) {
    return this.pagesService.getRevisions(site, pageKey);
  }

  @Post(':pageKey/restore')
  @RequireSiteAccess('ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Restore a previous revision into the page draft' })
  restoreRevision(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('pageKey') pageKey: string,
    @Body() dto: RestorePageRevisionDto,
  ) {
    return this.pagesService.restoreRevision(site, admin.id, pageKey, dto);
  }
}
