import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ResolvedSiteContext } from '../auth/auth.types.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { UpdateEntitySeoDto, UpdateGlobalSeoDto } from './dto/seo.dto.js';

const SKD_EMPIRE_SITE_KEY = 'skd-empire';
const GLOBAL_PAGE_KEY = '__global__';
const GLOBAL_ROUTE_PATH = '__global__';

export interface PublicPageSeoDefinition {
  pageKey: string;
  pageName: string;
  routePath: string;
  defaultTitle: string;
  defaultDescription: string;
}

export const PUBLIC_PAGES_REGISTRY: PublicPageSeoDefinition[] = [
  {
    pageKey: 'home',
    pageName: 'Homepage',
    routePath: '/',
    defaultTitle: 'SKD Empire | Luxury Real Estate & Architectural Developments',
    defaultDescription:
      'SKD Empire is an Indian real estate development company creating remarkable architectural spaces, landmark residential developments, and visionary urban communities.',
  },
  {
    pageKey: 'upcoming-projects',
    pageName: 'Upcoming Projects',
    routePath: '/upcoming-projects',
    defaultTitle: 'Upcoming Projects',
    defaultDescription:
      'Explore SKD Empire projects, including SKD Anandvan, YEIDA plots and the Noida Commercial Tower design proposal.',
  },
  {
    pageKey: 'skd-dholera-smart-enclave',
    pageName: 'SKD Dholera Smart Enclave',
    routePath: '/projects/skd-dholera-smart-enclave',
    defaultTitle: 'SKD Dholera Smart Enclave | SKD Empire',
    defaultDescription:
      'Explore SKD Dholera Smart Enclave and discover Dholera SIR planning, infrastructure, connectivity, and regional development highlights.',
  },
  {
    pageKey: 'privacy-policy',
    pageName: 'Privacy Policy',
    routePath: '/privacy-policy',
    defaultTitle: 'Privacy Policy',
    defaultDescription: 'How SKD Empire handles enquiry information and privacy choices.',
  },
  {
    pageKey: 'cookie-policy',
    pageName: 'Cookie Policy',
    routePath: '/cookie-policy',
    defaultTitle: 'Cookie Policy',
    defaultDescription: 'Cookie categories and consent choices used by SKD Empire.',
  },
  {
    pageKey: 'terms',
    pageName: 'Terms & Conditions',
    routePath: '/terms',
    defaultTitle: 'Terms & Conditions',
    defaultDescription: 'Terms and Conditions for SKD Empire.',
  },
];

export interface SeoValidationWarning {
  targetType: 'SITE' | 'PAGE' | 'PROJECT';
  targetKey: string;
  targetLabel: string;
  severity: 'warning' | 'info';
  code: string;
  message: string;
}

@Injectable()
export class SeoService {
  constructor(private readonly prisma: PrismaService) {}

  private assertSkdEmpireScope(site: ResolvedSiteContext) {
    if (site.key !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `SEO Management is restricted to "${SKD_EMPIRE_SITE_KEY}" in Phase 8`,
      );
    }
  }

  private assertSafeText(value: string | null | undefined, fieldName: string): string | null {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/<script\b/i.test(trimmed) || /javascript:/i.test(trimmed)) {
      throw new BadRequestException(`${fieldName} contains disallowed script content`);
    }
    return trimmed;
  }

  private validateCanonicalUrl(
    value: string | null | undefined,
    allowRelative: boolean,
  ): string | null {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/<script\b/i.test(trimmed) || /javascript:/i.test(trimmed)) {
      throw new BadRequestException('Canonical URL contains disallowed script content');
    }
    if (allowRelative && trimmed.startsWith('/')) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new BadRequestException('Canonical URL must use http:// or https://');
      }
      return trimmed.replace(/\/+$/, '');
    } catch {
      throw new BadRequestException(
        allowRelative
          ? 'Canonical URL must be an http(s) URL or start with /'
          : 'Website canonical base URL must be a valid http(s) URL',
      );
    }
  }

  private validateImageUrl(value: string | null | undefined): string | null {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('/')) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new BadRequestException('Open Graph image URL must use http:// or https://');
      }
      return trimmed;
    } catch {
      throw new BadRequestException(
        'Open Graph image URL must be an http(s) URL or a site-relative path starting with /',
      );
    }
  }

  private resolveMediaUrl(storageKey: string | null | undefined): string | null {
    if (!storageKey) return null;
    const normalized = storageKey.replace(/^\/+/, '');
    return `/api/cms-media/${normalized}`;
  }

  private async validateOgMedia(
    siteId: string,
    ogImageMediaId: string | null | undefined,
  ): Promise<string | null> {
    if (!ogImageMediaId) return null;
    const media = await this.prisma.mediaAsset.findFirst({
      where: { id: ogImageMediaId, siteId },
      select: { id: true, mimeType: true },
    });
    if (!media) {
      throw new BadRequestException('Selected Open Graph image does not belong to this site');
    }
    if (!media.mimeType.startsWith('image/')) {
      throw new BadRequestException('Selected Open Graph media asset must be an image');
    }
    return media.id;
  }

  private mapSeoRecord(
    record: {
      id: string;
      siteName: string | null;
      title: string;
      description: string | null;
      keywords: string[];
      ogTitle: string | null;
      ogDescription: string | null;
      ogImageMediaId: string | null;
      ogImageUrl: string | null;
      ogImageMedia?: { storageKey: string; mimeType: string; altText: string | null } | null;
      twitterTitle: string | null;
      twitterDescription: string | null;
      twitterCard: string | null;
      canonicalUrl: string | null;
      noIndex: boolean;
      noFollow: boolean;
      updatedAt: Date;
    } | null,
  ) {
    if (!record) return null;
    const mediaUrl = this.resolveMediaUrl(record.ogImageMedia?.storageKey);
    return {
      id: record.id,
      siteName: record.siteName,
      title: record.title,
      description: record.description,
      keywords: record.keywords,
      ogTitle: record.ogTitle,
      ogDescription: record.ogDescription,
      ogImageMediaId: record.ogImageMediaId,
      ogImageUrl: mediaUrl ?? record.ogImageUrl,
      ogImageExternalUrl: record.ogImageUrl,
      twitterTitle: record.twitterTitle,
      twitterDescription: record.twitterDescription,
      twitterCard: (record.twitterCard as 'summary' | 'summary_large_image' | null) ?? 'summary_large_image',
      canonicalUrl: record.canonicalUrl,
      noIndex: record.noIndex,
      noFollow: record.noFollow,
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  private buildDefaultGlobal() {
    const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || 'https://skdempire.com').replace(
      /\/+$/,
      '',
    );
    return {
      id: null as string | null,
      siteName: 'SKD Empire',
      title: 'SKD Empire | Luxury Real Estate & Architectural Developments',
      description:
        'SKD Empire is an Indian real estate development company creating remarkable architectural spaces, landmark residential developments, and visionary urban communities.',
      keywords: [
        'SKD Empire',
        'luxury real estate India',
        'Dholera development',
        'architectural developments',
      ],
      ogTitle: 'SKD Empire | Luxury Real Estate & Architectural Developments',
      ogDescription:
        'SKD Empire creates landmark residential developments, plotted townships, and visionary urban communities across India.',
      ogImageMediaId: null as string | null,
      ogImageUrl: '/images/hero-poster.webp',
      ogImageExternalUrl: '/images/hero-poster.webp',
      twitterTitle: null as string | null,
      twitterDescription: null as string | null,
      twitterCard: 'summary_large_image' as const,
      canonicalUrl: baseUrl,
      noIndex: false,
      noFollow: false,
      updatedAt: null as string | null,
    };
  }

  async getGlobalSeo(site: ResolvedSiteContext) {
    this.assertSkdEmpireScope(site);
    const record = await this.prisma.seoMeta.findFirst({
      where: { siteId: site.id, entityType: 'SITE', pageKey: GLOBAL_PAGE_KEY },
      include: {
        ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
      },
    });
    const defaults = this.buildDefaultGlobal();
    const mapped = this.mapSeoRecord(record);
    return mapped ? { ...defaults, ...mapped } : defaults;
  }

  async updateGlobalSeo(
    site: ResolvedSiteContext,
    actorId: string,
    dto: UpdateGlobalSeoDto,
  ) {
    this.assertSkdEmpireScope(site);
    const title = this.assertSafeText(dto.title, 'Title');
    if (!title) {
      throw new BadRequestException('Default SEO title is required');
    }
    const siteName = this.assertSafeText(dto.siteName, 'Website name') ?? 'SKD Empire';
    const description = this.assertSafeText(dto.description, 'Description');
    const canonicalUrl = this.validateCanonicalUrl(dto.canonicalUrl, false);
    const ogTitle = this.assertSafeText(dto.ogTitle, 'OG Title');
    const ogDescription = this.assertSafeText(dto.ogDescription, 'OG Description');
    const ogImageMediaId = await this.validateOgMedia(site.id, dto.ogImageMediaId);
    const ogImageUrl = this.validateImageUrl(dto.ogImageUrl);
    const twitterTitle = this.assertSafeText(dto.twitterTitle, 'Twitter Title');
    const twitterDescription = this.assertSafeText(
      dto.twitterDescription,
      'Twitter Description',
    );
    const keywords = (dto.keywords ?? [])
      .map((k) => this.assertSafeText(k, 'Keyword'))
      .filter((k): k is string => Boolean(k));

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.seoMeta.findFirst({
        where: { siteId: site.id, entityType: 'SITE', pageKey: GLOBAL_PAGE_KEY },
        select: { id: true },
      });

      const payload = {
        siteName,
        title,
        description,
        canonicalUrl,
        ogTitle,
        ogDescription,
        ogImageMediaId,
        ogImageUrl,
        twitterTitle,
        twitterDescription,
        twitterCard: dto.twitterCard ?? 'summary_large_image',
        noIndex: dto.noIndex ?? false,
        noFollow: dto.noFollow ?? false,
        keywords,
      };

      const saved = existing
        ? await tx.seoMeta.update({
            where: { id: existing.id },
            data: payload,
            include: {
              ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
            },
          })
        : await tx.seoMeta.create({
            data: {
              siteId: site.id,
              entityType: 'SITE',
              pageKey: GLOBAL_PAGE_KEY,
              routePath: GLOBAL_ROUTE_PATH,
              ...payload,
            },
            include: {
              ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
            },
          });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: existing ? 'UPDATE' : 'CREATE',
          entityType: 'SeoMeta',
          entityId: saved.id,
          metadata: { scope: 'GLOBAL', title: saved.title },
        },
      });

      return this.mapSeoRecord(saved);
    });
  }

  async listPageSeo(site: ResolvedSiteContext) {
    this.assertSkdEmpireScope(site);
    const records = await this.prisma.seoMeta.findMany({
      where: { siteId: site.id, entityType: 'PAGE' },
      include: {
        ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
      },
    });
    const byKey = new Map(records.map((r) => [r.pageKey, r]));

    return PUBLIC_PAGES_REGISTRY.map((def) => {
      const record = byKey.get(def.pageKey) ?? null;
      return {
        pageKey: def.pageKey,
        pageName: def.pageName,
        routePath: def.routePath,
        defaultTitle: def.defaultTitle,
        defaultDescription: def.defaultDescription,
        seo: this.mapSeoRecord(record),
      };
    });
  }

  async getPageSeo(site: ResolvedSiteContext, pageKey: string) {
    this.assertSkdEmpireScope(site);
    const def = PUBLIC_PAGES_REGISTRY.find((p) => p.pageKey === pageKey);
    if (!def) {
      throw new NotFoundException(`Unknown pageKey "${pageKey}"`);
    }
    const record = await this.prisma.seoMeta.findFirst({
      where: { siteId: site.id, entityType: 'PAGE', pageKey },
      include: {
        ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
      },
    });
    return {
      ...def,
      seo: this.mapSeoRecord(record),
    };
  }

  async updatePageSeo(
    site: ResolvedSiteContext,
    actorId: string,
    pageKey: string,
    dto: UpdateEntitySeoDto,
  ) {
    this.assertSkdEmpireScope(site);
    const def = PUBLIC_PAGES_REGISTRY.find((p) => p.pageKey === pageKey);
    if (!def) {
      throw new NotFoundException(`Unknown pageKey "${pageKey}"`);
    }

    const title = this.assertSafeText(dto.title, 'Title') ?? def.defaultTitle;
    const description =
      this.assertSafeText(dto.description, 'Description') ?? def.defaultDescription;
    const canonicalUrl = this.validateCanonicalUrl(dto.canonicalUrl, true);
    const ogTitle = this.assertSafeText(dto.ogTitle, 'OG Title');
    const ogDescription = this.assertSafeText(dto.ogDescription, 'OG Description');
    const ogImageMediaId = await this.validateOgMedia(site.id, dto.ogImageMediaId);
    const ogImageUrl = this.validateImageUrl(dto.ogImageUrl);
    const twitterTitle = this.assertSafeText(dto.twitterTitle, 'Twitter Title');
    const twitterDescription = this.assertSafeText(
      dto.twitterDescription,
      'Twitter Description',
    );
    const keywords = (dto.keywords ?? [])
      .map((k) => this.assertSafeText(k, 'Keyword'))
      .filter((k): k is string => Boolean(k));

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.seoMeta.findFirst({
        where: { siteId: site.id, entityType: 'PAGE', pageKey },
        select: { id: true },
      });

      const payload = {
        title,
        description,
        canonicalUrl,
        ogTitle,
        ogDescription,
        ogImageMediaId,
        ogImageUrl,
        twitterTitle,
        twitterDescription,
        twitterCard: dto.twitterCard ?? 'summary_large_image',
        noIndex: dto.noIndex ?? false,
        noFollow: dto.noFollow ?? false,
        keywords,
      };

      const saved = existing
        ? await tx.seoMeta.update({
            where: { id: existing.id },
            data: payload,
            include: {
              ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
            },
          })
        : await tx.seoMeta.create({
            data: {
              siteId: site.id,
              entityType: 'PAGE',
              pageKey: def.pageKey,
              routePath: def.routePath,
              ...payload,
            },
            include: {
              ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
            },
          });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: existing ? 'UPDATE' : 'CREATE',
          entityType: 'SeoMeta',
          entityId: saved.id,
          metadata: { scope: 'PAGE', pageKey: def.pageKey, routePath: def.routePath },
        },
      });

      return {
        ...def,
        seo: this.mapSeoRecord(saved),
      };
    });
  }

  async getProjectSeo(site: ResolvedSiteContext, projectId: string) {
    this.assertSkdEmpireScope(site);
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        projectSites: { some: { siteId: site.id } },
      },
      include: {
        coverMedia: { select: { storageKey: true } },
      },
    });
    if (!project) {
      throw new NotFoundException(`Project "${projectId}" not found for this site`);
    }

    const record = await this.prisma.seoMeta.findFirst({
      where: { siteId: site.id, entityType: 'PROJECT', entityId: project.id },
      include: {
        ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
      },
    });

    return {
      projectId: project.id,
      slug: project.slug,
      name: project.name,
      location: project.location,
      publishStatus: project.publishStatus,
      lifecycleStatus: project.lifecycleStatus,
      defaultTitle: project.name,
      defaultDescription:
        project.shortSummary || project.description || `${project.name} by SKD Empire`,
      defaultOgImageUrl: this.resolveMediaUrl(project.coverMedia?.storageKey),
      seo: this.mapSeoRecord(record),
    };
  }

  async updateProjectSeo(
    site: ResolvedSiteContext,
    actorId: string,
    projectId: string,
    dto: UpdateEntitySeoDto,
  ) {
    this.assertSkdEmpireScope(site);
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        projectSites: { some: { siteId: site.id } },
      },
      include: {
        coverMedia: { select: { storageKey: true } },
      },
    });
    if (!project) {
      throw new NotFoundException(`Project "${projectId}" not found for this site`);
    }

    const title = this.assertSafeText(dto.title, 'Title') ?? project.name;
    const description =
      this.assertSafeText(dto.description, 'Description') ??
      project.shortSummary ??
      project.description ??
      null;
    const canonicalUrl = this.validateCanonicalUrl(dto.canonicalUrl, true);
    const ogTitle = this.assertSafeText(dto.ogTitle, 'OG Title');
    const ogDescription = this.assertSafeText(dto.ogDescription, 'OG Description');
    const ogImageMediaId = await this.validateOgMedia(site.id, dto.ogImageMediaId);
    const ogImageUrl = this.validateImageUrl(dto.ogImageUrl);
    const twitterTitle = this.assertSafeText(dto.twitterTitle, 'Twitter Title');
    const twitterDescription = this.assertSafeText(
      dto.twitterDescription,
      'Twitter Description',
    );
    const keywords = (dto.keywords ?? [])
      .map((k) => this.assertSafeText(k, 'Keyword'))
      .filter((k): k is string => Boolean(k));

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.seoMeta.findFirst({
        where: { siteId: site.id, entityType: 'PROJECT', entityId: project.id },
        select: { id: true },
      });

      const payload = {
        title,
        description,
        canonicalUrl,
        ogTitle,
        ogDescription,
        ogImageMediaId,
        ogImageUrl,
        twitterTitle,
        twitterDescription,
        twitterCard: dto.twitterCard ?? 'summary_large_image',
        noIndex: dto.noIndex ?? false,
        noFollow: dto.noFollow ?? false,
        keywords,
      };

      const saved = existing
        ? await tx.seoMeta.update({
            where: { id: existing.id },
            data: payload,
            include: {
              ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
            },
          })
        : await tx.seoMeta.create({
            data: {
              siteId: site.id,
              entityType: 'PROJECT',
              entityId: project.id,
              ...payload,
            },
            include: {
              ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
            },
          });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: existing ? 'UPDATE' : 'CREATE',
          entityType: 'SeoMeta',
          entityId: saved.id,
          metadata: {
            scope: 'PROJECT',
            projectId: project.id,
            slug: project.slug,
          },
        },
      });

      return {
        projectId: project.id,
        slug: project.slug,
        name: project.name,
        location: project.location,
        publishStatus: project.publishStatus,
        lifecycleStatus: project.lifecycleStatus,
        defaultTitle: project.name,
        defaultDescription:
          project.shortSummary || project.description || `${project.name} by SKD Empire`,
        defaultOgImageUrl: this.resolveMediaUrl(project.coverMedia?.storageKey),
        seo: this.mapSeoRecord(saved),
      };
    });
  }

  async getOverview(site: ResolvedSiteContext) {
    this.assertSkdEmpireScope(site);
    const [globalSeo, pages, projects, projectSeoRecords, mediaAssets] = await Promise.all([
      this.getGlobalSeo(site),
      this.listPageSeo(site),
      this.prisma.project.findMany({
        where: {
          projectSites: { some: { siteId: site.id } },
        },
        include: {
          coverMedia: { select: { storageKey: true } },
        },
        orderBy: [{ sortOrder: 'asc' }, { updatedAt: 'desc' }],
      }),
      this.prisma.seoMeta.findMany({
        where: { siteId: site.id, entityType: 'PROJECT' },
        include: {
          ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
        },
      }),
      this.prisma.mediaAsset.findMany({
        where: {
          siteId: site.id,
          mimeType: { startsWith: 'image/' },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          fileName: true,
          storageKey: true,
          mimeType: true,
          altText: true,
        },
      }),
    ]);

    const seoByProjectId = new Map(projectSeoRecords.map((r) => [r.entityId, r]));

    const mappedProjects = projects.map((p) => {
      const seo = seoByProjectId.get(p.id) ?? null;
      return {
        projectId: p.id,
        slug: p.slug,
        name: p.name,
        location: p.location,
        publishStatus: p.publishStatus,
        lifecycleStatus: p.lifecycleStatus,
        isIndexEligible: p.publishStatus === 'PUBLISHED',
        defaultTitle: p.name,
        defaultDescription:
          p.shortSummary || p.description || `${p.name} by SKD Empire`,
        defaultOgImageUrl: this.resolveMediaUrl(p.coverMedia?.storageKey),
        updatedAt: p.updatedAt.toISOString(),
        seo: this.mapSeoRecord(seo),
      };
    });

    const warnings = this.computeValidationWarnings(
      globalSeo,
      pages,
      mappedProjects,
    );

    return {
      global: globalSeo,
      pages,
      projects: mappedProjects,
      mediaOptions: mediaAssets.map((m) => ({
        id: m.id,
        fileName: m.fileName,
        url: this.resolveMediaUrl(m.storageKey) ?? '',
        altText: m.altText,
      })),
      warnings,
    };
  }

  private computeValidationWarnings(
    globalSeo: Awaited<ReturnType<SeoService['getGlobalSeo']>>,
    pages: Awaited<ReturnType<SeoService['listPageSeo']>>,
    projects: Array<{
      projectId: string;
      slug: string;
      name: string;
      publishStatus: string;
      lifecycleStatus: string;
      isIndexEligible: boolean;
      defaultTitle: string;
      defaultDescription: string;
      defaultOgImageUrl: string | null;
      seo: ReturnType<SeoService['mapSeoRecord']>;
    }>,
  ): SeoValidationWarning[] {
    const warnings: SeoValidationWarning[] = [];
    const seenTitles = new Map<string, string>();
    const seenDescriptions = new Map<string, string>();

    if (!globalSeo.title?.trim()) {
      warnings.push({
        targetType: 'SITE',
        targetKey: 'global',
        targetLabel: 'Website SEO',
        severity: 'warning',
        code: 'MISSING_TITLE',
        message: 'Default Website SEO title is empty.',
      });
    }
    if (!globalSeo.description?.trim()) {
      warnings.push({
        targetType: 'SITE',
        targetKey: 'global',
        targetLabel: 'Website SEO',
        severity: 'warning',
        code: 'MISSING_DESCRIPTION',
        message: 'Default Website meta description is empty.',
      });
    }
    if (globalSeo.noIndex) {
      warnings.push({
        targetType: 'SITE',
        targetKey: 'global',
        targetLabel: 'Website SEO',
        severity: 'warning',
        code: 'GLOBAL_NOINDEX',
        message: 'Default indexing policy is set to noindex.',
      });
    }

    for (const page of pages) {
      const effectiveTitle = (page.seo?.title ?? page.defaultTitle).trim();
      const effectiveDesc = (page.seo?.description ?? page.defaultDescription).trim();
      const effectiveOg = page.seo?.ogImageUrl ?? globalSeo.ogImageUrl;

      if (!effectiveTitle) {
        warnings.push({
          targetType: 'PAGE',
          targetKey: page.pageKey,
          targetLabel: page.pageName,
          severity: 'warning',
          code: 'MISSING_TITLE',
          message: `Missing SEO title for ${page.pageName}.`,
        });
      } else {
        const normTitle = effectiveTitle.toLowerCase();
        const prev = seenTitles.get(normTitle);
        if (prev) {
          warnings.push({
            targetType: 'PAGE',
            targetKey: page.pageKey,
            targetLabel: page.pageName,
            severity: 'warning',
            code: 'DUPLICATE_TITLE',
            message: `Title duplicates "${prev}".`,
          });
        } else {
          seenTitles.set(normTitle, page.pageName);
        }
      }

      if (!effectiveDesc) {
        warnings.push({
          targetType: 'PAGE',
          targetKey: page.pageKey,
          targetLabel: page.pageName,
          severity: 'warning',
          code: 'MISSING_DESCRIPTION',
          message: `Missing meta description for ${page.pageName}.`,
        });
      } else {
        const normDesc = effectiveDesc.toLowerCase();
        const prev = seenDescriptions.get(normDesc);
        if (prev) {
          warnings.push({
            targetType: 'PAGE',
            targetKey: page.pageKey,
            targetLabel: page.pageName,
            severity: 'warning',
            code: 'DUPLICATE_DESCRIPTION',
            message: `Description duplicates "${prev}".`,
          });
        } else {
          seenDescriptions.set(normDesc, page.pageName);
        }
      }

      if (!effectiveOg) {
        warnings.push({
          targetType: 'PAGE',
          targetKey: page.pageKey,
          targetLabel: page.pageName,
          severity: 'info',
          code: 'MISSING_OG_IMAGE',
          message: `No Open Graph image configured for ${page.pageName}.`,
        });
      }

      if (page.seo?.noIndex) {
        warnings.push({
          targetType: 'PAGE',
          targetKey: page.pageKey,
          targetLabel: page.pageName,
          severity: 'info',
          code: 'NOINDEX_ENABLED',
          message: `${page.pageName} is marked noindex and excluded from sitemap.`,
        });
      }
    }

    for (const proj of projects) {
      if (!proj.isIndexEligible) {
        if (proj.seo && !proj.seo.noIndex) {
          warnings.push({
            targetType: 'PROJECT',
            targetKey: proj.projectId,
            targetLabel: proj.name,
            severity: 'info',
            code: 'UNPUBLISHED_PROJECT_INDEXING',
            message: `${proj.name} is ${proj.publishStatus.toLowerCase()} / ${proj.lifecycleStatus.toLowerCase()} and automatically excluded from public indexing.`,
          });
        }
        continue;
      }

      const effectiveTitle = (proj.seo?.title ?? proj.defaultTitle).trim();
      const effectiveDesc = (proj.seo?.description ?? proj.defaultDescription).trim();
      const effectiveOg = proj.seo?.ogImageUrl ?? proj.defaultOgImageUrl ?? globalSeo.ogImageUrl;

      if (!effectiveTitle) {
        warnings.push({
          targetType: 'PROJECT',
          targetKey: proj.projectId,
          targetLabel: proj.name,
          severity: 'warning',
          code: 'MISSING_TITLE',
          message: `Missing SEO title for published project ${proj.name}.`,
        });
      } else {
        const normTitle = effectiveTitle.toLowerCase();
        const prev = seenTitles.get(normTitle);
        if (prev) {
          warnings.push({
            targetType: 'PROJECT',
            targetKey: proj.projectId,
            targetLabel: proj.name,
            severity: 'warning',
            code: 'DUPLICATE_TITLE',
            message: `Title duplicates "${prev}".`,
          });
        } else {
          seenTitles.set(normTitle, proj.name);
        }
      }

      if (!effectiveDesc) {
        warnings.push({
          targetType: 'PROJECT',
          targetKey: proj.projectId,
          targetLabel: proj.name,
          severity: 'warning',
          code: 'MISSING_DESCRIPTION',
          message: `Missing meta description for published project ${proj.name}.`,
        });
      }

      if (!effectiveOg) {
        warnings.push({
          targetType: 'PROJECT',
          targetKey: proj.projectId,
          targetLabel: proj.name,
          severity: 'info',
          code: 'MISSING_OG_IMAGE',
          message: `No Open Graph or cover image for ${proj.name}.`,
        });
      }

      if (proj.seo?.noIndex) {
        warnings.push({
          targetType: 'PROJECT',
          targetKey: proj.projectId,
          targetLabel: proj.name,
          severity: 'info',
          code: 'NOINDEX_ENABLED',
          message: `${proj.name} is marked noindex and excluded from sitemap.`,
        });
      }
    }

    return warnings;
  }

  async getPublicSeo(siteKey: string) {
    if (siteKey !== SKD_EMPIRE_SITE_KEY) {
      throw new NotFoundException(`Site "${siteKey}" not found`);
    }
    const site = await this.prisma.site.findUnique({
      where: { key: siteKey },
      select: { id: true, key: true, isActive: true },
    });
    if (!site || !site.isActive) {
      throw new NotFoundException(`Active site "${siteKey}" not found`);
    }

    const [globalRecord, pageRecords, publishedProjects, projectSeoRecords] =
      await Promise.all([
        this.prisma.seoMeta.findFirst({
          where: { siteId: site.id, entityType: 'SITE', pageKey: GLOBAL_PAGE_KEY },
          include: {
            ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
          },
        }),
        this.prisma.seoMeta.findMany({
          where: { siteId: site.id, entityType: 'PAGE' },
          include: {
            ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
          },
        }),
        this.prisma.project.findMany({
          where: {
            projectSites: { some: { siteId: site.id } },
            publishStatus: 'PUBLISHED',
          },
          select: {
            id: true,
            slug: true,
            name: true,
            shortSummary: true,
            description: true,
            location: true,
            updatedAt: true,
            coverMedia: { select: { storageKey: true } },
          },
        }),
        this.prisma.seoMeta.findMany({
          where: { siteId: site.id, entityType: 'PROJECT' },
          include: {
            ogImageMedia: { select: { storageKey: true, mimeType: true, altText: true } },
          },
        }),
      ]);

    const defaults = this.buildDefaultGlobal();
    const mappedGlobal = this.mapSeoRecord(globalRecord);
    const global = mappedGlobal ? { ...defaults, ...mappedGlobal } : defaults;

    const pages: Record<string, ReturnType<SeoService['mapSeoRecord']>> = {};
    for (const p of pageRecords) {
      if (p.pageKey) {
        pages[p.pageKey] = this.mapSeoRecord(p);
      }
    }

    const seoByProjectId = new Map(projectSeoRecords.map((r) => [r.entityId, r]));
    const projects: Record<
      string,
      {
        slug: string;
        updatedAt: string;
        seo: ReturnType<SeoService['mapSeoRecord']>;
      }
    > = {};

    for (const proj of publishedProjects) {
      const seoRecord = seoByProjectId.get(proj.id) ?? null;
      projects[proj.slug] = {
        slug: proj.slug,
        updatedAt: proj.updatedAt.toISOString(),
        seo: this.mapSeoRecord(seoRecord),
      };
    }

    return {
      global,
      pages,
      projects,
    };
  }
}
