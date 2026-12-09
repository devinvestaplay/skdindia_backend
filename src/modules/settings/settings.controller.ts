import { Body, Controller, Get, Param, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedAdmin, ResolvedSiteContext } from '../auth/auth.types.js';
import { CurrentAdmin } from '../auth/decorators/current-admin.decorator.js';
import { CurrentSite } from '../auth/decorators/current-site.decorator.js';
import { RequireSiteAccess } from '../auth/decorators/require-site-access.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { SiteAccessGuard } from '../auth/guards/site-access.guard.js';
import { SettingsService } from './settings.service.js';

@ApiTags('Admin Settings (SKD Empire)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Site-Key', required: false, example: 'skd-empire' })
@ApiQuery({ name: 'site', required: false, example: 'skd-empire' })
@Controller('admin/settings')
@UseGuards(JwtAuthGuard, SiteAccessGuard)
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get all site settings groups for skd-empire' })
  getAll(@CurrentSite() site: ResolvedSiteContext) {
    return this.settingsService.getAllAdminSettings(site);
  }

  @Get(':group')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get a single settings group for skd-empire' })
  getGroup(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('group') group: string,
  ) {
    return this.settingsService.getAdminSettingGroup(site, group);
  }

  @Patch(':group')
  @RequireSiteAccess('ADMIN')
  @ApiOperation({ summary: 'Update a settings group for skd-empire (ADMIN/SUPER_ADMIN only)' })
  updateGroup(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('group') group: string,
    @Body() payload: Record<string, unknown>,
  ) {
    return this.settingsService.updateAdminSettingGroup(
      site,
      admin.id,
      group,
      payload,
    );
  }
}
