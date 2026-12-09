import { Controller, Get, Param } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { ProjectsService } from './projects.service.js';

@ApiTags('Public Projects (SKD Empire)')
@Controller('public/sites/:siteKey/projects')
export class PublicProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Get()
  @ApiOperation({
    summary: 'List published SKD Empire projects from immutable published snapshots',
  })
  @ApiParam({ name: 'siteKey', example: 'skd-empire' })
  @ApiOkResponse({ description: 'Published projects and archived slug exclusions' })
  getPublicProjects(@Param('siteKey') siteKey: string) {
    return this.projectsService.getPublicProjects(siteKey);
  }

  @Get(':slug')
  @ApiOperation({
    summary: 'Get a single published SKD Empire project by slug from published snapshot',
  })
  @ApiParam({ name: 'siteKey', example: 'skd-empire' })
  @ApiParam({ name: 'slug', example: 'skd-dholera-smart-enclave' })
  @ApiOkResponse({ description: 'Published project snapshot or status indicator' })
  getPublicProjectBySlug(
    @Param('siteKey') siteKey: string,
    @Param('slug') slug: string,
  ) {
    return this.projectsService.getPublicProjectBySlug(siteKey, slug);
  }
}
