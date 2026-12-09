import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { SettingsService } from './settings.service.js';

@ApiTags('Public Settings (SKD Empire)')
@Controller('public/sites/:siteKey/settings')
export class PublicSettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Get sanitized public settings for skd-empire' })
  @ApiParam({ name: 'siteKey', example: 'skd-empire' })
  getPublicSettings(@Param('siteKey') siteKey: string) {
    return this.settingsService.getPublicSettings(siteKey);
  }
}
