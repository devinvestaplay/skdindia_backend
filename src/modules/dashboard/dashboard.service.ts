import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ResolvedSiteContext } from '../auth/auth.types.js';

export interface DashboardOverviewResponse {
  site: ResolvedSiteContext;
  counts: {
    totalProjects: number;
    publishedProjects: number;
    draftProjects: number;
    newEnquiries: number;
    totalEnquiries: number;
    publishedPages: number;
    mediaAssets: number;
  };
}

export interface RecentActivityItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: Date;
  actor: {
    id: string;
    fullName: string;
    email: string;
  } | null;
}

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(site: ResolvedSiteContext): Promise<DashboardOverviewResponse> {
    const [
      totalProjects,
      publishedProjects,
      draftProjects,
      newEnquiries,
      totalEnquiries,
      publishedPages,
      mediaAssets,
    ] = await Promise.all([
      this.prisma.projectSite.count({
        where: { siteId: site.id },
      }),
      this.prisma.projectSite.count({
        where: { siteId: site.id, project: { publishStatus: 'PUBLISHED' } },
      }),
      this.prisma.projectSite.count({
        where: { siteId: site.id, project: { publishStatus: 'DRAFT' } },
      }),
      this.prisma.enquiry.count({
        where: { siteId: site.id, status: 'NEW' },
      }),
      this.prisma.enquiry.count({
        where: { siteId: site.id },
      }),
      this.prisma.page.count({
        where: { siteId: site.id, publishStatus: 'PUBLISHED' },
      }),
      this.prisma.mediaAsset.count({
        where: {
          OR: [{ siteId: site.id }, { isShared: true }],
        },
      }),
    ]);

    return {
      site,
      counts: {
        totalProjects,
        publishedProjects,
        draftProjects,
        newEnquiries,
        totalEnquiries,
        publishedPages,
        mediaAssets,
      },
    };
  }

  async getRecentActivity(
    site: ResolvedSiteContext,
    limit = 15,
  ): Promise<{ site: ResolvedSiteContext; items: RecentActivityItem[] }> {
    const safeLimit = Math.min(Math.max(Math.trunc(limit) || 15, 1), 50);

    const rows = await this.prisma.auditLog.findMany({
      where: { siteId: site.id },
      orderBy: { createdAt: 'desc' },
      take: safeLimit,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        createdAt: true,
        actor: {
          select: {
            id: true,
            fullName: true,
            email: true,
          },
        },
      },
    });

    return {
      site,
      items: rows,
    };
  }
}
