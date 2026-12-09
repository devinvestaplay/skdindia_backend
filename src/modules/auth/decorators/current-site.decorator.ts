import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { AuthenticatedRequest, ResolvedSiteContext } from '../auth.types.js';

export const CurrentSite = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): ResolvedSiteContext | undefined => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    return request.site;
  },
);
