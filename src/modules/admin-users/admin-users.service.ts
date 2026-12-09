import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuthService } from '../auth/auth.service.js';
import type { AuthenticatedAdmin, ResolvedSiteContext } from '../auth/auth.types.js';
import { SKD_EMPIRE_SITE_KEY } from '../projects/projects.service.js';
import type { ChangePasswordDto, UpdateAdminAccessDto } from './dto/admin-users.dto.js';

@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
  ) {}

  private assertSkdEmpireScope(site: ResolvedSiteContext): void {
    if (site.key !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `Admin user management is scoped exclusively to "${SKD_EMPIRE_SITE_KEY}"`,
      );
    }
  }

  async listUsers(site: ResolvedSiteContext) {
    this.assertSkdEmpireScope(site);

    const now = new Date();
    const users = await this.prisma.adminUser.findMany({
      where: {
        OR: [
          { role: 'SUPER_ADMIN' },
          { siteAccesses: { some: { siteId: site.id } } },
        ],
      },
      orderBy: [{ role: 'asc' }, { email: 'asc' }],
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        siteAccesses: {
          where: { siteId: site.id },
          select: { role: true },
        },
        _count: {
          select: {
            refreshTokens: {
              where: {
                revokedAt: null,
                expiresAt: { gt: now },
              },
            },
          },
        },
      },
    });

    return {
      site,
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        role: u.role,
        siteRole: u.role === 'SUPER_ADMIN' ? 'ADMIN' : (u.siteAccesses[0]?.role ?? null),
        isActive: u.isActive,
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
        activeSessions: u._count.refreshTokens,
      })),
    };
  }

  async updateAccess(
    site: ResolvedSiteContext,
    actor: AuthenticatedAdmin,
    targetUserId: string,
    dto: UpdateAdminAccessDto,
  ) {
    this.assertSkdEmpireScope(site);

    const target = await this.prisma.adminUser.findUnique({
      where: { id: targetUserId },
      select: { id: true, email: true, role: true, isActive: true },
    });
    if (!target) {
      throw new NotFoundException(`Admin user "${targetUserId}" not found`);
    }

    // Prevent privilege escalation by non-SUPER_ADMIN
    if (actor.role !== 'SUPER_ADMIN') {
      if (target.role === 'SUPER_ADMIN' || dto.role === 'SUPER_ADMIN') {
        throw new ForbiddenException(
          'Only SUPER_ADMIN may manage SUPER_ADMIN accounts or roles',
        );
      }
      if (dto.role === 'ADMIN' && actor.role !== 'ADMIN') {
        throw new ForbiddenException('Insufficient permissions to grant ADMIN role');
      }
    }

    // Protect the last active SUPER_ADMIN
    const demotingSuperAdmin =
      target.role === 'SUPER_ADMIN' && dto.role !== undefined && dto.role !== 'SUPER_ADMIN';
    const disablingSuperAdmin =
      target.role === 'SUPER_ADMIN' && dto.isActive === false;

    if (demotingSuperAdmin || disablingSuperAdmin) {
      const activeSuperAdminCount = await this.prisma.adminUser.count({
        where: { role: 'SUPER_ADMIN', isActive: true },
      });
      if (activeSuperAdminCount <= 1) {
        throw new BadRequestException(
          'Cannot demote or deactivate the last active SUPER_ADMIN',
        );
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.adminUser.update({
        where: { id: target.id },
        data: {
          ...(dto.role !== undefined ? { role: dto.role } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          isActive: true,
          lastLoginAt: true,
        },
      });

      if (dto.siteRole !== undefined) {
        if (dto.siteRole === null) {
          await tx.adminSiteAccess.deleteMany({
            where: { adminUserId: target.id, siteId: site.id },
          });
        } else {
          await tx.adminSiteAccess.upsert({
            where: {
              adminUserId_siteId: { adminUserId: target.id, siteId: site.id },
            },
            update: { role: dto.siteRole },
            create: {
              adminUserId: target.id,
              siteId: site.id,
              role: dto.siteRole,
            },
          });
        }
      }

      if (dto.isActive === false) {
        await tx.refreshToken.updateMany({
          where: { userId: target.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'AdminUser',
          entityId: target.id,
          metadata: {
            targetEmail: target.email,
            role: dto.role,
            siteRole: dto.siteRole,
            isActive: dto.isActive,
          },
        },
      });

      return user;
    });

    return updated;
  }

  async changeOwnPassword(actor: AuthenticatedAdmin, dto: ChangePasswordDto) {
    const user = await this.prisma.adminUser.findUnique({
      where: { id: actor.id },
      select: { id: true, passwordHash: true, isActive: true },
    });
    if (!user || !user.isActive) {
      throw new ForbiddenException('Active admin account required');
    }

    const valid = await this.authService.verifyPassword(
      user.passwordHash,
      dto.currentPassword,
    );
    if (!valid) {
      throw new BadRequestException('Current password is incorrect');
    }

    const nextHash = await this.authService.hashPassword(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.adminUser.update({
        where: { id: actor.id },
        data: { passwordHash: nextHash },
      });
      await tx.refreshToken.updateMany({
        where: { userId: actor.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          actorId: actor.id,
          action: 'UPDATE',
          entityType: 'AdminUser',
          entityId: actor.id,
          metadata: { action: 'password_changed' },
        },
      });
    });

    return { success: true };
  }

  async revokeSessions(
    site: ResolvedSiteContext,
    actor: AuthenticatedAdmin,
    targetUserId: string,
  ) {
    this.assertSkdEmpireScope(site);

    const target = await this.prisma.adminUser.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true },
    });
    if (!target) {
      throw new NotFoundException(`Admin user "${targetUserId}" not found`);
    }

    if (
      actor.role !== 'SUPER_ADMIN' &&
      target.role === 'SUPER_ADMIN' &&
      actor.id !== target.id
    ) {
      throw new ForbiddenException('Cannot revoke sessions for a SUPER_ADMIN');
    }

    const result = await this.prisma.refreshToken.updateMany({
      where: { userId: target.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId: actor.id,
        siteId: site.id,
        action: 'UPDATE',
        entityType: 'RefreshToken',
        entityId: target.id,
        metadata: { revokedCount: result.count },
      },
    });

    return { success: true, revokedCount: result.count };
  }
}
