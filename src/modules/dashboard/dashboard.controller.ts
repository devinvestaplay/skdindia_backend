import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { ResolvedSiteContext } from '../auth/auth.types.js';
import { CurrentSite } from '../auth/decorators/current-site.decorator.js';
import { RequireSiteAccess } from '../auth/decorators/require-site-access.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { SiteAccessGuard } from '../auth/guards/site-access.guard.js';
import { DashboardService } from './dashboard.service.js';

@ApiTags('Admin Dashboard')
@ApiBearerAuth()
@Controller('admin/dashboard')
@UseGuards(JwtAuthGuard, SiteAccessGuard)
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get('overview')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get real database counts scoped to the selected site' })
  @ApiHeader({ name: 'X-Site-Key', required: false, example: 'skd-empire' })
  @ApiQuery({ name: 'site', required: false, example: 'skd-empire' })
  @ApiOkResponse({ description: 'Site-scoped dashboard overview counts' })
  getOverview(@CurrentSite() site: ResolvedSiteContext) {
    return this.dashboardService.getOverview(site);
  }

  @Get('recent-activity')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get recent site-scoped audit activity' })
  @ApiHeader({ name: 'X-Site-Key', required: false, example: 'skd-empire' })
  @ApiQuery({ name: 'site', required: false, example: 'skd-empire' })
  @ApiQuery({ name: 'limit', required: false, example: 15 })
  @ApiOkResponse({ description: 'Recent audit log entries for the selected site' })
  getRecentActivity(
    @CurrentSite() site: ResolvedSiteContext,
    @Query('limit') limit?: string,
  ) {
    const parsedLimit = limit ? Number.parseInt(limit, 10) : 15;
    return this.dashboardService.getRecentActivity(site, parsedLimit);
  }
}
