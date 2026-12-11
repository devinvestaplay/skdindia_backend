import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { PrismaModule } from '../../prisma/prisma.module.js';
import { PagesController } from './pages.controller.js';
import { PagesService } from './pages.service.js';
import { PublicPagesController } from './public-pages.controller.js';

@Module({
  imports: [PrismaModule, AuthModule],
  controllers: [PagesController, PublicPagesController],
  providers: [PagesService],
  exports: [PagesService],
})
export class PagesModule {}
