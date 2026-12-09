import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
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
  AddEnquiryNoteDto,
  ListEnquiriesQueryDto,
  UpdateEnquiryDto,
} from './dto/enquiries.dto.js';
import { EnquiriesService } from './enquiries.service.js';

@ApiTags('Admin Enquiries (SKD Empire)')
@ApiBearerAuth()
@ApiHeader({ name: 'X-Site-Key', required: false, example: 'skd-empire' })
@ApiQuery({ name: 'site', required: false, example: 'skd-empire' })
@Controller('admin/enquiries')
@UseGuards(JwtAuthGuard, SiteAccessGuard)
export class EnquiriesController {
  constructor(private readonly enquiriesService: EnquiriesService) {}

  @Get('summary')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get enquiry CRM summary counts for skd-empire' })
  getSummary(@CurrentSite() site: ResolvedSiteContext) {
    return this.enquiriesService.getSummary(site);
  }

  @Get('export')
  @RequireSiteAccess('ADMIN')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="skd-empire-enquiries.csv"')
  @ApiOperation({ summary: 'Export filtered enquiries to CSV (ADMIN/SUPER_ADMIN only)' })
  exportCsv(
    @CurrentSite() site: ResolvedSiteContext,
    @Query() query: ListEnquiriesQueryDto,
  ) {
    return this.enquiriesService.exportCsv(site, query);
  }

  @Get()
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'List enquiries with search, filters, and pagination' })
  listEnquiries(
    @CurrentSite() site: ResolvedSiteContext,
    @Query() query: ListEnquiriesQueryDto,
  ) {
    return this.enquiriesService.listEnquiries(site, query);
  }

  @Get(':id')
  @RequireSiteAccess('VIEWER')
  @ApiOperation({ summary: 'Get full enquiry detail with notes and status history' })
  getDetail(
    @CurrentSite() site: ResolvedSiteContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.enquiriesService.getEnquiryDetail(site, id);
  }

  @Patch(':id')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Update enquiry status, assignee, or follow-up date' })
  updateEnquiry(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateEnquiryDto,
  ) {
    return this.enquiriesService.updateEnquiry(site, admin.id, id, dto);
  }

  @Post(':id/notes')
  @RequireSiteAccess('EDITOR')
  @ApiOperation({ summary: 'Add an internal note to an enquiry' })
  addNote(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: AddEnquiryNoteDto,
  ) {
    return this.enquiriesService.addNote(site, admin.id, id, dto);
  }

  @Post(':id/anonymize')
  @RequireSiteAccess('ADMIN')
  @ApiOperation({ summary: 'Anonymize personal data for an enquiry (privacy retention)' })
  anonymize(
    @CurrentSite() site: ResolvedSiteContext,
    @CurrentAdmin() admin: AuthenticatedAdmin,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.enquiriesService.anonymizeEnquiry(site, admin.id, id);
  }
}
