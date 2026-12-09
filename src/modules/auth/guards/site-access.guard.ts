import {
  BadRequestException,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { SiteAccessRole } from '../../../generated/prisma/enums.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { AuthenticatedRequest } from '../auth.types.js';
import { SITE_ACCESS_ROLE_KEY } from '../decorators/require-site-access.decorator.js';

const SITE_ROLE_RANK: Record<SiteAccessRole, number> = {
  VIEWER: 1,
  EDITOR: 2,
  ADMIN: 3,
};

@Injectable()
export class SiteAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredSiteRole =
      this.reflector.getAllAndOverride<SiteAccessRole | undefined>(
        SITE_ACCESS_ROLE_KEY,
        [context.getHandler(), context.getClass()],
      ) ?? 'VIEWER';

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const user = request.user;

    if (!user) {
      throw new ForbiddenException('Authenticated admin user required');
    }

    const siteKey = this.extractSiteKey(request);
    if (!siteKey) {
      throw new BadRequestException(
        'Site key is required via X-Site-Key header or ?site= query parameter',
      );
    }

    const site = await this.prisma.site.findUnique({
      where: { key: siteKey },
      select: { id: true, key: true, name: true, isActive: true },
    });

    if (!site || !site.isActive) {
      throw new ForbiddenException(`Site "${siteKey}" is not active or does not exist`);
    }

    if (user.role !== 'SUPER_ADMIN') {
      const access = user.sites.find((s) => s.siteId === site.id);
      if (!access) {
        throw new ForbiddenException(`You do not have access to site "${site.key}"`);
      }

      if (SITE_ROLE_RANK[access.role] < SITE_ROLE_RANK[requiredSiteRole]) {
        throw new ForbiddenException(
          `Insufficient site permissions for "${site.key}" (requires ${requiredSiteRole})`,
        );
      }
    }

    request.site = {
      id: site.id,
      key: site.key,
      name: site.name,
    };

    return true;
  }

  private extractSiteKey(request: AuthenticatedRequest): string | undefined {
    const headerKey = request.headers['x-site-key'];
    if (typeof headerKey === 'string' && headerKey.trim().length > 0) {
      return headerKey.trim();
    }

    const querySite = request.query?.site;
    if (typeof querySite === 'string' && querySite.trim().length > 0) {
      return querySite.trim();
    }

    const paramSiteKey = request.params?.siteKey;
    if (typeof paramSiteKey === 'string' && paramSiteKey.trim().length > 0) {
      return paramSiteKey.trim();
    }

    return undefined;
  }
}
