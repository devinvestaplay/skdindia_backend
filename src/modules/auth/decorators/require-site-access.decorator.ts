import { SetMetadata } from '@nestjs/common';
import type { SiteAccessRole } from '../../../generated/prisma/enums.js';

export const SITE_ACCESS_ROLE_KEY = 'auth_site_access_role';
export const RequireSiteAccess = (minRole: SiteAccessRole = 'VIEWER') =>
  SetMetadata(SITE_ACCESS_ROLE_KEY, minRole);
