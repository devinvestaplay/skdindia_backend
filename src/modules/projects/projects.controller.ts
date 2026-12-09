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
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiHeader,
  ApiOkResponse,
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
import { ListProjectsQueryDto } from './dto/list-projects-query.dto.js';
import {
  CreateExternalMediaDto,
  UpdateProjectDocumentsDto,
  UpdateProjectVideosDto,
} from './dto/project-media.dto.js';
import {
  CreateProjectDto,
  UpdateGalleryDto,
  UpdateHighlightsDto,
  UpdateProjectDto,
  UpdateSectorDetailsDto,
} from './dto/project-payload.dto.js';
import { ProjectsService, type UploadedFilePayload } from './projects.service.js';

@ApiTags('Admin Projects (SKD Empire)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Site-Key', required: false, example: 'skd-empire' })
@ApiQuery({ name: 'site', required: false, example: 'skd-empire' })
@Controller('admin/projects')
@UseGuards(JwtAuthGuard, SiteAccessGuard)
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'List projects for skd-empire with pagination and filters' })
  @ApiOkResponse({ description: 'Paginated project list' })
  listProjects(
    @CurrentSite() site: ResolvedSiteContext,
    @Query() query: ListProjectsQueryDto,
  ) {
    return this.projectsService.listProjects(site, query);
  }

  @Get('media-options')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'List existing MediaAsset records available for project association' })
  listMediaOptions(@CurrentSite() site: ResolvedSiteContext) {
    return this.projectsService.listMediaOptions(site);
  }

  @Post('media/upload')
  @RequireSiteAccess('EDITOR')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 25 * 1024 * 1024 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({ summary: 'Upload an original image, video, or PDF asset for SKD Empire projects' })
  uploadProjectMedia(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @UploadedFile() file: UploadedFilePayload | undefined,
  ) {
    return this.projectsService.uploadProjectMedia(site, admin.id, file);
  }

  @Post('media/external-url')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Register an external image, video, or PDF URL as a MediaAsset' })
  registerExternalMedia(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Body() dto: CreateExternalMediaDto,
  ) {
    return this.projectsService.registerExternalMedia(site, admin.id, dto);
  }

  @Post()
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Create a new draft project for skd-empire' })
  createProject(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Body() dto: CreateProjectDto,
  ) {
    return this.projectsService.createProject(site, admin.id, dto);
  }

  @Get(':id')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get full project details including highlights, sector details, and gallery' })
  getProject(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.projectsService.getProject(site, id);
  }

  @Patch(':id')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Update project details and save as draft' })
  updateProjectDraft(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.projectsService.updateProjectDraft(site, admin.id, id, dto);
  }

  @Put(':id/highlights')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Replace ordered project highlights (saves draft)' })
  updateHighlights(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateHighlightsDto,
  ) {
    return this.projectsService.updateHighlights(site, admin.id, id, dto);
  }

  @Put(':id/sector-details')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Update YEIDA sector details, info cards, and key highlights (saves draft)' })
  updateSectorDetails(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateSectorDetailsDto,
  ) {
    return this.projectsService.updateSectorDetails(site, admin.id, id, dto);
  }

  @Put(':id/gallery')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Associate existing media assets with the project (saves draft)' })
  updateGallery(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateGalleryDto,
  ) {
    return this.projectsService.updateGallery(site, admin.id, id, dto);
  }

  @Put(':id/videos')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Update project videos and playback configuration (saves draft)' })
  updateVideos(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProjectVideosDto,
  ) {
    return this.projectsService.updateVideos(site, admin.id, id, dto);
  }

  @Put(':id/documents')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Update project brochures and PDF documents (saves draft)' })
  updateDocuments(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateProjectDocumentsDto,
  ) {
    return this.projectsService.updateDocuments(site, admin.id, id, dto);
  }

  @Get(':id/preview')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Preview unpublished draft project content' })
  getPreview(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.projectsService.getPreview(site, id);
  }

  @Get(':id/published')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get the currently published snapshot for a project' })
  getPublishedSnapshot(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.projectsService.getPublishedSnapshot(site, id);
  }

  @Post(':id/publish')
  @RequireSiteAccess('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Publish approved project content' })
  publishProject(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.projectsService.publishProject(site, admin.id, id);
  }

  @Post(':id/archive')
  @RequireSiteAccess('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archive a project while preserving historical enquiries and audit logs' })
  archiveProject(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.projectsService.archiveProject(site, admin.id, id);
  }
}
