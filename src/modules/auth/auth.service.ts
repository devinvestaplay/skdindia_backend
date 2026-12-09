import { createHash, randomBytes } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as argon2 from 'argon2';
import type { CookieOptions, Request, Response } from 'express';
import type { AdminRole, SiteAccessRole } from '../../generated/prisma/enums.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type {
  AccessTokenPayload,
  AuthenticatedAdmin,
  SiteAccessSummary,
} from './auth.types.js';

export const ACCESS_COOKIE_NAME = 'skd_access_token';
export const REFRESH_COOKIE_NAME = 'skd_refresh_token';

interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlDays: number;
  private readonly cookieSecure: boolean;
  private readonly cookieSameSite: 'lax' | 'strict' | 'none';

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {
    const secret = this.configService.get<string>('JWT_ACCESS_SECRET');
    if (!secret || secret.trim().length < 32) {
      throw new Error(
        'JWT_ACCESS_SECRET environment variable must be defined and at least 32 characters',
      );
    }
    this.accessSecret = secret;
    this.accessTtlSeconds = Number(
      this.configService.get<string | number>('JWT_ACCESS_TTL_SECONDS', 900),
    );
    this.refreshTtlDays = Number(
      this.configService.get<string | number>('REFRESH_TOKEN_TTL_DAYS', 7),
    );

    const nodeEnv = this.configService.get<string>('NODE_ENV', 'development');
    const configuredSecure = this.configService.get<string>('COOKIE_SECURE');
    this.cookieSecure =
      configuredSecure !== undefined
        ? configuredSecure === 'true'
        : nodeEnv === 'production';

    const sameSiteRaw = this.configService.get<string>('COOKIE_SAME_SITE', 'lax');
    this.cookieSameSite =
      sameSiteRaw === 'strict' || sameSiteRaw === 'none' ? sameSiteRaw : 'lax';
  }

  async hashPassword(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verifyPassword(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  hashRefreshToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  async login(
    email: string,
    password: string,
    req: Request,
    res: Response,
  ): Promise<{ user: AuthenticatedAdmin; expiresIn: number }> {
    const normalizedEmail = email.trim().toLowerCase();
    const userRecord = await this.prisma.adminUser.findUnique({
      where: { email: normalizedEmail },
    });

    if (!userRecord || !userRecord.isActive) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const passwordValid = await this.verifyPassword(userRecord.passwordHash, password);
    if (!passwordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const now = new Date();
    const meta = this.extractRequestMeta(req);

    await this.prisma.adminUser.update({
      where: { id: userRecord.id },
      data: { lastLoginAt: now },
    });

    const user = await this.buildAuthenticatedAdmin(userRecord.id);
    const { accessToken, rawRefreshToken } = await this.issueTokenPair(
      user.id,
      user.email,
      user.role,
      meta,
    );

    await this.prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'LOGIN',
        entityType: 'AdminUser',
        entityId: user.id,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    this.setAuthCookies(res, accessToken, rawRefreshToken);

    return {
      user,
      expiresIn: this.accessTtlSeconds,
    };
  }

  async refresh(
    rawRefreshTokenInput: string | undefined,
    req: Request,
    res: Response,
  ): Promise<{ user: AuthenticatedAdmin; expiresIn: number }> {
    const rawRefreshToken =
      rawRefreshTokenInput?.trim() ||
      (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined)?.trim();

    if (!rawRefreshToken) {
      this.clearAuthCookies(res);
      throw new UnauthorizedException('Refresh token is missing');
    }

    const tokenHash = this.hashRefreshToken(rawRefreshToken);
    const existingToken = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!existingToken) {
      this.clearAuthCookies(res);
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Replay detection: if a previously revoked token is reused, revoke all sessions for that user.
    if (existingToken.revokedAt !== null) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: existingToken.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      this.clearAuthCookies(res);
      throw new UnauthorizedException('Refresh token reuse detected; all sessions revoked');
    }

    if (existingToken.expiresAt <= new Date() || !existingToken.user.isActive) {
      await this.prisma.refreshToken.update({
        where: { id: existingToken.id },
        data: { revokedAt: new Date() },
      });
      this.clearAuthCookies(res);
      throw new UnauthorizedException('Refresh token expired or account disabled');
    }

    const meta = this.extractRequestMeta(req);

    // Rotate: revoke current token and issue a fresh pair
    await this.prisma.refreshToken.update({
      where: { id: existingToken.id },
      data: { revokedAt: new Date() },
    });

    const user = await this.buildAuthenticatedAdmin(existingToken.userId);
    const { accessToken, rawRefreshToken: nextRefreshToken } = await this.issueTokenPair(
      user.id,
      user.email,
      user.role,
      meta,
    );

    this.setAuthCookies(res, accessToken, nextRefreshToken);

    return {
      user,
      expiresIn: this.accessTtlSeconds,
    };
  }

  async logout(
    rawRefreshTokenInput: string | undefined,
    req: Request,
    res: Response,
    actorId?: string,
  ): Promise<{ success: true }> {
    const rawRefreshToken =
      rawRefreshTokenInput?.trim() ||
      (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined)?.trim();

    let resolvedActorId = actorId;

    if (rawRefreshToken) {
      const tokenHash = this.hashRefreshToken(rawRefreshToken);
      const tokenRecord = await this.prisma.refreshToken.findUnique({
        where: { tokenHash },
      });
      if (tokenRecord) {
        resolvedActorId ??= tokenRecord.userId;
        if (tokenRecord.revokedAt === null) {
          await this.prisma.refreshToken.update({
            where: { id: tokenRecord.id },
            data: { revokedAt: new Date() },
          });
        }
      }
    }

    if (resolvedActorId) {
      const meta = this.extractRequestMeta(req);
      await this.prisma.auditLog.create({
        data: {
          actorId: resolvedActorId,
          action: 'LOGOUT',
          entityType: 'AdminUser',
          entityId: resolvedActorId,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
        },
      });
    }

    this.clearAuthCookies(res);
    return { success: true };
  }

  async verifyAccessToken(token: string): Promise<AuthenticatedAdmin> {
    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token, {
        secret: this.accessSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    if (payload.type !== 'access' || !payload.sub) {
      throw new UnauthorizedException('Invalid access token payload');
    }

    return this.buildAuthenticatedAdmin(payload.sub);
  }

  async buildAuthenticatedAdmin(userId: string): Promise<AuthenticatedAdmin> {
    const user = await this.prisma.adminUser.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isActive: true,
        lastLoginAt: true,
        siteAccesses: {
          select: {
            role: true,
            site: {
              select: {
                id: true,
                key: true,
                name: true,
                isActive: true,
              },
            },
          },
        },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Admin account is inactive or not found');
    }

    let sites: SiteAccessSummary[];
    if (user.role === 'SUPER_ADMIN') {
      const allActiveSites = await this.prisma.site.findMany({
        where: { isActive: true },
        orderBy: { key: 'asc' },
        select: { id: true, key: true, name: true },
      });
      sites = allActiveSites.map((s) => ({
        siteId: s.id,
        key: s.key,
        name: s.name,
        role: 'ADMIN' as SiteAccessRole,
      }));
    } else {
      sites = user.siteAccesses
        .filter((access) => access.site.isActive)
        .map((access) => ({
          siteId: access.site.id,
          key: access.site.key,
          name: access.site.name,
          role: access.role,
        }))
        .sort((a, b) => a.key.localeCompare(b.key));
    }

    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
      lastLoginAt: user.lastLoginAt,
      sites,
    };
  }

  private async issueTokenPair(
    userId: string,
    email: string,
    role: AdminRole,
    meta: RequestMeta,
  ): Promise<{ accessToken: string; rawRefreshToken: string }> {
    const payload: AccessTokenPayload = {
      sub: userId,
      email,
      role,
      type: 'access',
    };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.accessSecret,
      expiresIn: this.accessTtlSeconds,
    });

    const rawRefreshToken = randomBytes(48).toString('base64url');
    const tokenHash = this.hashRefreshToken(rawRefreshToken);
    const expiresAt = new Date(
      Date.now() + this.refreshTtlDays * 24 * 60 * 60 * 1000,
    );

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    return { accessToken, rawRefreshToken };
  }

  private setAuthCookies(
    res: Response,
    accessToken: string,
    rawRefreshToken: string,
  ): void {
    const baseOptions: CookieOptions = {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: this.cookieSameSite,
    };

    res.cookie(ACCESS_COOKIE_NAME, accessToken, {
      ...baseOptions,
      path: '/api',
      maxAge: this.accessTtlSeconds * 1000,
    });

    res.cookie(REFRESH_COOKIE_NAME, rawRefreshToken, {
      ...baseOptions,
      path: '/api/auth',
      maxAge: this.refreshTtlDays * 24 * 60 * 60 * 1000,
    });
  }

  private clearAuthCookies(res: Response): void {
    const baseOptions: CookieOptions = {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: this.cookieSameSite,
    };

    res.clearCookie(ACCESS_COOKIE_NAME, { ...baseOptions, path: '/api' });
    res.clearCookie(REFRESH_COOKIE_NAME, { ...baseOptions, path: '/api/auth' });
  }

  private extractRequestMeta(req: Request): RequestMeta {
    const forwarded = req.headers['x-forwarded-for'];
    const ipAddress =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0]?.trim() || null
        : req.ip || null;
    const userAgentHeader = req.headers['user-agent'];
    const userAgent =
      typeof userAgentHeader === 'string' ? userAgentHeader.slice(0, 512) : null;
    return { ipAddress, userAgent };
  }
}
