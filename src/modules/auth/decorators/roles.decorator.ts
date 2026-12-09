import { SetMetadata } from '@nestjs/common';
import type { AdminRole } from '../../../generated/prisma/enums.js';

export const ROLES_KEY = 'auth_roles';
export const Roles = (...roles: AdminRole[]) => SetMetadata(ROLES_KEY, roles);
