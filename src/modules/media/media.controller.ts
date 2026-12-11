import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiHeader,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedAdmin, ResolvedSiteContext } from '../auth/auth.types.js';
import { CurrentAdmin } from '../auth/decorators/current-admin.decorator.js';
import { CurrentSite } from '../auth/decorators/current-site.decorator.js';
import { RequireSiteAccess } from '../auth/decorators/require-site-access.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { SiteAccessGuard } from '../auth/guards/site-access.guard.js';
import { ListMediaQueryDto, UpdateMediaDto } from './dto/media.dto.js';
import { MediaService } from './media.service.js';

@ApiTags('Admin Media Library (SKD Empire)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Site-Key', required: false, example: 'skd-empire' })
@ApiQuery({ name: 'site', required: false, example: 'skd-empire' })
@Controller('admin/media')
@UseGuards(JwtAuthGuard, SiteAccessGuard)
export class MediaController {
  constructor(private readonly mediaService: MediaService) {}

  @Get()
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'List media assets with usage references and pagination' })
  listMedia(
    @CurrentSite() site: ResolvedSiteContext,
    @Query() query: ListMediaQueryDto,
  ) {
    return this.mediaService.listMedia(site, query);
  }

  @Post('upload')
  @RequireSiteAccess('EDITOR')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 25 * 1024 * 1024 } }))
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload a media asset to the SKD Empire Media Library' })
  uploadMedia(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @UploadedFile()
    file?: { originalname: string; mimetype: string; size: number; buffer: Buffer },
  ) {
    return this.mediaService.uploadMedia(site, admin.id, file);
  }

  @Get(':id/usage')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get CMS references for a media asset' })
  getUsage(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.mediaService.getMediaUsage(site, id);
  }

  @Patch(':id')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Update media asset alt text or caption' })
  updateMedia(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateMediaDto,
  ) {
    return this.mediaService.updateMedia(site, admin.id, id, dto);
  }

  @Delete(':id')
  @RequireSiteAccess('ADMIN')
  @ApiOperation({ summary: 'Delete an unused media asset (blocked if referenced in CMS)' })
  deleteMedia(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.mediaService.deleteMedia(site, admin.id, id);
  }
}
