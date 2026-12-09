import { Body, Controller, Param, Post, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import { CreatePublicEnquiryDto } from './dto/enquiries.dto.js';
import { EnquiriesService } from './enquiries.service.js';

@ApiTags('Public Enquiries (SKD Empire)')
@Controller('public/sites/:siteKey/enquiries')
export class PublicEnquiriesController {
  constructor(private readonly enquiriesService: EnquiriesService) {}

  @Post()
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: 15, ttl: 60_000 } })
  @ApiOperation({ summary: 'Submit and persist a public lead enquiry for skd-empire' })
  @ApiParam({ name: 'siteKey', example: 'skd-empire' })
  createPublicEnquiry(
    @Param('siteKey') siteKey: string,
    @Body() dto: CreatePublicEnquiryDto,
  ) {
    return this.enquiriesService.createPublicEnquiry(siteKey, dto);
  }
}
