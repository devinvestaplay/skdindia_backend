import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedAdmin, SiteAccessSummary } from '../auth/auth.types.js';
import { CurrentAdmin } from '../auth/decorators/current-admin.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';

@ApiTags('Admin Sites')
@ApiBearerAuth()
@Controller('admin/sites')
@UseGuards(JwtAuthGuard)
export class SitesController {
  @Get()
  @ApiOperation({ summary: 'List active sites authorized for the current admin' })
  @ApiOkResponse({ description: 'Authorized sites list' })
  listAuthorizedSites(@CurrentAdmin() admin: AuthenticatedAdmin): {
    sites: SiteAccessSummary[];
  } {
    return { sites: admin.sites };
  }
}
