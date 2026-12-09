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
  enquiryMetrics: {
    newEnquiriesToday: number;
    pendingFollowUps: number;
    recentLeads: Array<{
      id: string;
      fullName: string;
      projectNameSnapshot: string | null;
      source: string;
      status: string;
      createdAt: Date;
    }>;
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
    const now = new Date();
    const startOfToday = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );

    const [
      totalProjects,
      publishedProjects,
      draftProjects,
      newEnquiries,
      totalEnquiries,
      publishedPages,
      mediaAssets,
      newEnquiriesToday,
      pendingFollowUps,
      recentLeads,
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
      this.prisma.enquiry.count({
        where: { siteId: site.id, createdAt: { gte: startOfToday } },
      }),
      this.prisma.enquiry.count({
        where: {
          siteId: site.id,
          OR: [
            { status: 'FOLLOW_UP' },
            {
              followUpAt: { lte: now },
              status: { notIn: ['CONVERTED', 'CLOSED', 'SPAM'] },
            },
          ],
        },
      }),
      this.prisma.enquiry.findMany({
        where: { siteId: site.id },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          fullName: true,
          projectNameSnapshot: true,
          source: true,
          status: true,
          createdAt: true,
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
      enquiryMetrics: {
        newEnquiriesToday,
        pendingFollowUps,
        recentLeads,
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
