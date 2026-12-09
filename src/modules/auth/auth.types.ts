import type { Request } from 'express';
import type { AdminRole, SiteAccessRole } from '../../generated/prisma/enums.js';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: AdminRole;
  type: 'access';
}

export interface SiteAccessSummary {
  siteId: string;
  key: string;
  name: string;
  role: SiteAccessRole;
}

export interface AuthenticatedAdmin {
  id: string;
  email: string;
  fullName: string;
  role: AdminRole;
  isActive: boolean;
  lastLoginAt: Date | null;
  sites: SiteAccessSummary[];
}

export interface ResolvedSiteContext {
  id: string;
  key: string;
  name: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedAdmin;
  site?: ResolvedSiteContext;
}
