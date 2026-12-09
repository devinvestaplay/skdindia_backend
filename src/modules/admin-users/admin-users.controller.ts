import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import { AdminUsersService } from './admin-users.service.js';
import { ChangePasswordDto, UpdateAdminAccessDto } from './dto/admin-users.dto.js';

@ApiTags('Admin Users & Security')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Site-Key', required: false, example: 'skd-empire' })
@ApiQuery({ name: 'site', required: false, example: 'skd-empire' })
@Controller('admin/users')
@UseGuards(JwtAuthGuard)
export class AdminUsersController {
  constructor(private readonly adminUsersService: AdminUsersService) {}

  @Get()
  @UseGuards(SiteAccessGuard)
  @RequireSiteAccess('ADMIN')
  @ApiOperation({ summary: 'List authorized admin users for skd-empire' })
  listUsers(@CurrentSite() site: ResolvedSiteContext) {
    return this.adminUsersService.listUsers(site);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change current authenticated admin password' })
  changePassword(
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.adminUsersService.changeOwnPassword(admin, dto);
  }

  @Patch(':id/access')
  @UseGuards(SiteAccessGuard)
  @RequireSiteAccess('ADMIN')
  @ApiOperation({ summary: 'Update admin role, active status, or skd-empire site access' })
  updateAccess(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateAdminAccessDto,
  ) {
    return this.adminUsersService.updateAccess(site, admin, id, dto);
  }

  @Post(':id/revoke-sessions')
  @UseGuards(SiteAccessGuard)
  @RequireSiteAccess('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all active refresh-token sessions for an admin user' })
  revokeSessions(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.adminUsersService.revokeSessions(site, admin, id);
  }
}
