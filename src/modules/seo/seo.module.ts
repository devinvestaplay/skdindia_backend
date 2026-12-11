import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { PublicSeoController } from './public-seo.controller.js';
import { SeoController } from './seo.controller.js';
import { SeoService } from './seo.service.js';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [SeoController, PublicSeoController],
  providers: [SeoService],
  exports: [SeoService],
})
export class SeoModule {}
