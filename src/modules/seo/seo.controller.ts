import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedAdmin, ResolvedSiteContext } from '../auth/auth.types.js';
import { CurrentAdmin } from '../auth/decorators/current-admin.decorator.js';
import { CurrentSite } from '../auth/decorators/current-site.decorator.js';
import { RequireSiteAccess } from '../auth/decorators/require-site-access.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { SiteAccessGuard } from '../auth/guards/site-access.guard.js';
import { UpdateEntitySeoDto, UpdateGlobalSeoDto } from './dto/seo.dto.js';
import { SeoService } from './seo.service.js';

@ApiTags('Admin SEO (SKD Empire)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Site-Key', required: false, example: 'skd-empire' })
@ApiQuery({ name: 'site', required: false, example: 'skd-empire' })
@Controller('admin/seo')
@UseGuards(JwtAuthGuard, SiteAccessGuard)
export class SeoController {
  constructor(private readonly seoService: SeoService) {}

  @Get()
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get SEO overview, pages, projects, media options, and validation warnings' })
  getOverview(@CurrentSite() site: ResolvedSiteContext) {
    return this.seoService.getOverview(site);
  }

  @Get('global')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get global website SEO settings' })
  getGlobalSeo(@CurrentSite() site: ResolvedSiteContext) {
    return this.seoService.getGlobalSeo(site);
  }

  @Patch('global')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Update global website SEO settings' })
  updateGlobalSeo(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Body() dto: UpdateGlobalSeoDto,
  ) {
    return this.seoService.updateGlobalSeo(site, admin.id, dto);
  }

  @Get('pages')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'List public pages and their SEO overrides' })
  listPageSeo(@CurrentSite() site: ResolvedSiteContext) {
    return this.seoService.listPageSeo(site);
  }

  @Get('pages/:pageKey')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get SEO metadata for a public page' })
  getPageSeo(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('pageKey') pageKey: string,
  ) {
    return this.seoService.getPageSeo(site, pageKey);
  }

  @Patch('pages/:pageKey')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Update SEO metadata for a public page' })
  updatePageSeo(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('pageKey') pageKey: string,
    @Body() dto: UpdateEntitySeoDto,
  ) {
    return this.seoService.updatePageSeo(site, admin.id, pageKey, dto);
  }

  @Get('projects/:projectId')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get SEO metadata for a project' })
  getProjectSeo(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
  ) {
    return this.seoService.getProjectSeo(site, projectId);
  }

  @Patch('projects/:projectId')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Update SEO metadata for a project' })
  updateProjectSeo(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('projectId', new ParseUUIDPipe()) projectId: string,
    @Body() dto: UpdateEntitySeoDto,
  ) {
    return this.seoService.updateProjectSeo(site, admin.id, projectId, dto);
  }
}
