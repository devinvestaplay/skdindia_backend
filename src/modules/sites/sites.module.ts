import { Module } from '@nestjs/common';
import { SitesController } from './sites.controller.js';

/**
 * SitesModule — manages SKD Group tenant sites (SKD Empire and SKD India)
 * and site-scoped configuration.
 */
@Module({
  controllers: [SitesController],
})
export class SitesModule {}
