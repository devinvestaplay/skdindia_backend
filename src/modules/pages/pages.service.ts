import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ResolvedSiteContext } from '../auth/auth.types.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  PublishPageDto,
  RestorePageRevisionDto,
  UpdatePageSectionDto,
} from './dto/pages.dto.js';
import {
  CONTROLLED_PAGE_REGISTRY,
  type RegistryPageDefinition,
  type RegistrySectionDefinition,
} from './page-registry.js';

const SKD_EMPIRE_SITE_KEY = 'skd-empire';

export interface SnapshotSection {
  sectionKey: string;
  sectionType: string;
  title: string | null;
  subtitle: string | null;
  body: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  mediaId: string | null;
  mediaUrl: string | null;
  content: Record<string, unknown> | null;
  sortOrder: number;
  isVisible: boolean;
}

interface PageSnapshot {
  pageKey: string;
  routePath: string;
  title: string;
  sections: SnapshotSection[];
}

@Injectable()
export class PagesService {
  constructor(private readonly prisma: PrismaService) {}

  private assertSkdEmpireScope(site: ResolvedSiteContext) {
    if (site.key !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `Pages Management is restricted to "${SKD_EMPIRE_SITE_KEY}" in Phase 11`,
      );
    }
  }

  private getRegistryPage(pageKey: string): RegistryPageDefinition {
    const found = CONTROLLED_PAGE_REGISTRY.find((p) => p.pageKey === pageKey);
    if (!found) {
      throw new NotFoundException(`Unknown controlled page "${pageKey}"`);
    }
    return found;
  }

  private getRegistrySection(
    pageDef: RegistryPageDefinition,
    sectionKey: string,
  ): RegistrySectionDefinition {
    const found = pageDef.sections.find((s) => s.sectionKey === sectionKey);
    if (!found) {
      throw new NotFoundException(
        `Unknown section "${sectionKey}" for page "${pageDef.pageKey}"`,
      );
    }
    return found;
  }

  private assertSafeString(
    value: string | null | undefined,
    fieldName: string,
  ): string | null {
    if (value === undefined || value === null) return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (
      /<script\b/i.test(trimmed) ||
      /javascript:/i.test(trimmed) ||
      /\bon[a-z]+\s*=/i.test(trimmed)
    ) {
      throw new BadRequestException(`${fieldName} contains disallowed script or event handler`);
    }
    return trimmed;
  }

  private sanitizeJsonContent(
    value: Record<string, unknown> | null | undefined,
  ): Record<string, unknown> | null {
    if (!value) return null;
    const serialized = JSON.stringify(value);
    if (
      /<script\b/i.test(serialized) ||
      /javascript:/i.test(serialized) ||
      /\bon[a-z]+\s*=/i.test(serialized)
    ) {
      throw new BadRequestException('Section content contains disallowed script content');
    }
    return value;
  }

  private validateApprovedHref(href: string | null | undefined): string | null {
    if (href === undefined || href === null) return null;
    const trimmed = href.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('#') || trimmed.startsWith('/')) {
      if (trimmed.startsWith('//')) {
        throw new BadRequestException('Protocol-relative URLs are not permitted');
      }
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        throw new BadRequestException('External CTA links must use https://');
      }
      return trimmed;
    } catch {
      throw new BadRequestException(
        'CTA link must be an internal path (/ or #) or an https:// URL',
      );
    }
  }

  private resolveMediaUrl(storageKey: string | null | undefined): string | null {
    if (!storageKey) return null;
    return `/api/cms-media/${storageKey.replace(/^\/+/, '')}`;
  }

  async importInitialPages(
    siteId: string,
    options: { dryRun?: boolean; actorId?: string } = {},
  ) {
    const dryRun = Boolean(options.dryRun);
    const report: Array<{
      pageKey: string;
      action: 'would_create' | 'created' | 'skipped_existing';
      sectionsAdded: number;
    }> = [];

    for (const def of CONTROLLED_PAGE_REGISTRY) {
      const existingPage = await this.prisma.page.findUnique({
        where: { siteId_slug: { siteId, slug: def.pageKey } },
        include: { sections: true },
      });

      if (!existingPage) {
        if (dryRun) {
          report.push({
            pageKey: def.pageKey,
            action: 'would_create',
            sectionsAdded: def.sections.length,
          });
          continue;
        }

        await this.prisma.$transaction(async (tx) => {
          const page = await tx.page.create({
            data: {
              siteId,
              slug: def.pageKey,
              title: def.title,
              pageType: def.pageType,
              publishStatus: 'PUBLISHED',
              publishedAt: new Date(),
            },
          });

          const createdSections: SnapshotSection[] = [];
          for (const sec of def.sections) {
            const createdSec = await tx.pageSection.create({
              data: {
                pageId: page.id,
                sectionKey: sec.sectionKey,
                sectionType: sec.sectionType,
                title: sec.defaults.title,
                subtitle: sec.defaults.subtitle,
                body: sec.defaults.body,
                ctaLabel: sec.defaults.ctaLabel,
                ctaHref: sec.defaults.ctaHref,
                content: (sec.defaults.content ?? undefined) as Prisma.InputJsonValue | undefined,
                sortOrder: sec.sortOrder,
                isVisible: true,
              },
            });
            createdSections.push({
              sectionKey: createdSec.sectionKey,
              sectionType: createdSec.sectionType,
              title: createdSec.title,
              subtitle: createdSec.subtitle,
              body: createdSec.body,
              ctaLabel: createdSec.ctaLabel,
              ctaHref: createdSec.ctaHref,
              mediaId: null,
              mediaUrl: null,
              content: (createdSec.content as Record<string, unknown> | null) ?? null,
              sortOrder: createdSec.sortOrder,
              isVisible: createdSec.isVisible,
            });
          }

          await tx.contentRevision.create({
            data: {
              siteId,
              entityType: 'PAGE',
              entityId: page.id,
              pageId: page.id,
              version: 1,
              publishStatus: 'PUBLISHED',
              isPublishedSnapshot: true,
              changeSummary: 'Initial controlled page import',
              createdById: options.actorId ?? null,
              snapshot: {
                pageKey: def.pageKey,
                routePath: def.routePath,
                title: def.title,
                sections: createdSections,
              } as unknown as Prisma.InputJsonValue,
            },
          });
        });

        report.push({
          pageKey: def.pageKey,
          action: 'created',
          sectionsAdded: def.sections.length,
        });
      } else {
        const existingKeys = new Set(existingPage.sections.map((s) => s.sectionKey));
        const missingSections = def.sections.filter((s) => !existingKeys.has(s.sectionKey));

        if (!dryRun && missingSections.length > 0) {
          for (const sec of missingSections) {
            await this.prisma.pageSection.create({
              data: {
                pageId: existingPage.id,
                sectionKey: sec.sectionKey,
                sectionType: sec.sectionType,
                title: sec.defaults.title,
                subtitle: sec.defaults.subtitle,
                body: sec.defaults.body,
                ctaLabel: sec.defaults.ctaLabel,
                ctaHref: sec.defaults.ctaHref,
                content: (sec.defaults.content ?? undefined) as Prisma.InputJsonValue | undefined,
                sortOrder: sec.sortOrder,
                isVisible: true,
              },
            });
          }
        }

        report.push({
          pageKey: def.pageKey,
          action: 'skipped_existing',
          sectionsAdded: missingSections.length,
        });
      }
    }

    return { dryRun, report };
  }

  private serializeDraftSections(
    sections: Array<{
      sectionKey: string;
      sectionType: string;
      title: string | null;
      subtitle: string | null;
      body: string | null;
      ctaLabel: string | null;
      ctaHref: string | null;
      mediaId: string | null;
      content: unknown;
      sortOrder: number;
      isVisible: boolean;
      media: { storageKey: string } | null;
    }>,
  ): SnapshotSection[] {
    return [...sections]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((s) => ({
        sectionKey: s.sectionKey,
        sectionType: s.sectionType,
        title: s.title,
        subtitle: s.subtitle,
        body: s.body,
        ctaLabel: s.ctaLabel,
        ctaHref: s.ctaHref,
        mediaId: s.mediaId,
        mediaUrl: this.resolveMediaUrl(s.media?.storageKey),
        content: (s.content as Record<string, unknown> | null) ?? null,
        sortOrder: s.sortOrder,
        isVisible: s.isVisible,
      }));
  }

  private hasDraftDiff(
    draftSections: SnapshotSection[],
    publishedSnapshot: PageSnapshot | null,
  ): boolean {
    if (!publishedSnapshot) return true;
    return JSON.stringify(draftSections) !== JSON.stringify(publishedSnapshot.sections);
  }

  async listPages(site: ResolvedSiteContext) {
    this.assertSkdEmpireScope(site);
    await this.importInitialPages(site.id);

    const pages = await this.prisma.page.findMany({
      where: {
        siteId: site.id,
        slug: { in: CONTROLLED_PAGE_REGISTRY.map((p) => p.pageKey) },
      },
      include: {
        sections: {
          include: { media: { select: { storageKey: true } } },
          orderBy: { sortOrder: 'asc' },
        },
        revisions: {
          where: { isPublishedSnapshot: true },
          take: 1,
          orderBy: { version: 'desc' },
        },
      },
    });

    const bySlug = new Map(pages.map((p) => [p.slug, p]));

    return {
      items: CONTROLLED_PAGE_REGISTRY.map((def) => {
        const page = bySlug.get(def.pageKey);
        const draftSections = page ? this.serializeDraftSections(page.sections) : [];
        const publishedSnap =
          (page?.revisions[0]?.snapshot as unknown as PageSnapshot | undefined) ?? null;

        return {
          id: page?.id ?? null,
          pageKey: def.pageKey,
          routePath: def.routePath,
          title: def.title,
          pageType: def.pageType,
          publishStatus: page?.publishStatus ?? 'DRAFT',
          hasDraftChanges: this.hasDraftDiff(draftSections, publishedSnap),
          sectionCount: def.sections.length,
          publishedAt: page?.publishedAt?.toISOString() ?? null,
          updatedAt: page?.updatedAt.toISOString() ?? null,
        };
      }),
    };
  }

  async getPage(site: ResolvedSiteContext, pageKey: string) {
    this.assertSkdEmpireScope(site);
    const def = this.getRegistryPage(pageKey);
    await this.importInitialPages(site.id);

    const page = await this.prisma.page.findUniqueOrThrow({
      where: { siteId_slug: { siteId: site.id, slug: def.pageKey } },
      include: {
        sections: {
          include: { media: { select: { storageKey: true, fileName: true } } },
          orderBy: { sortOrder: 'asc' },
        },
        revisions: {
          where: { isPublishedSnapshot: true },
          take: 1,
          orderBy: { version: 'desc' },
        },
      },
    });

    const draftSections = this.serializeDraftSections(page.sections);
    const publishedSnap =
      (page.revisions[0]?.snapshot as unknown as PageSnapshot | undefined) ?? null;

    return {
      id: page.id,
      pageKey: def.pageKey,
      routePath: def.routePath,
      title: page.title,
      pageType: page.pageType,
      publishStatus: page.publishStatus,
      hasDraftChanges: this.hasDraftDiff(draftSections, publishedSnap),
      publishedAt: page.publishedAt?.toISOString() ?? null,
      updatedAt: page.updatedAt.toISOString(),
      sections: def.sections.map((secDef) => {
        const draft = draftSections.find((s) => s.sectionKey === secDef.sectionKey);
        return {
          sectionKey: secDef.sectionKey,
          label: secDef.label,
          sectionType: secDef.sectionType,
          editableFields: secDef.editableFields,
          lockedNotes: secDef.lockedNotes,
          data: draft ?? {
            sectionKey: secDef.sectionKey,
            sectionType: secDef.sectionType,
            ...secDef.defaults,
            mediaId: null,
            mediaUrl: null,
            sortOrder: secDef.sortOrder,
            isVisible: true,
          },
        };
      }),
    };
  }

  async updateSection(
    site: ResolvedSiteContext,
    actorId: string,
    pageKey: string,
    sectionKey: string,
    dto: UpdatePageSectionDto,
  ) {
    this.assertSkdEmpireScope(site);
    const pageDef = this.getRegistryPage(pageKey);
    const secDef = this.getRegistrySection(pageDef, sectionKey);
    await this.importInitialPages(site.id);

    const page = await this.prisma.page.findUniqueOrThrow({
      where: { siteId_slug: { siteId: site.id, slug: pageDef.pageKey } },
    });

    if (dto.mediaId) {
      const media = await this.prisma.mediaAsset.findFirst({
        where: { id: dto.mediaId, OR: [{ siteId: site.id }, { isShared: true }] },
        select: { id: true, mimeType: true },
      });
      if (!media || !media.mimeType.startsWith('image/')) {
        throw new BadRequestException('Selected media asset must be a valid site image');
      }
    }

    const title =
      dto.title !== undefined ? this.assertSafeString(dto.title, 'Title') : undefined;
    const subtitle =
      dto.subtitle !== undefined
        ? this.assertSafeString(dto.subtitle, 'Subtitle')
        : undefined;
    const body =
      dto.body !== undefined ? this.assertSafeString(dto.body, 'Body') : undefined;
    const ctaLabel =
      dto.ctaLabel !== undefined
        ? this.assertSafeString(dto.ctaLabel, 'CTA Label')
        : undefined;
    const ctaHref =
      dto.ctaHref !== undefined ? this.validateApprovedHref(dto.ctaHref) : undefined;
    const content =
      dto.content !== undefined ? this.sanitizeJsonContent(dto.content) : undefined;

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.pageSection.update({
        where: {
          pageId_sectionKey: { pageId: page.id, sectionKey: secDef.sectionKey },
        },
        data: {
          ...(title !== undefined ? { title } : {}),
          ...(subtitle !== undefined ? { subtitle } : {}),
          ...(body !== undefined ? { body } : {}),
          ...(ctaLabel !== undefined ? { ctaLabel } : {}),
          ...(ctaHref !== undefined ? { ctaHref } : {}),
          ...(dto.mediaId !== undefined ? { mediaId: dto.mediaId } : {}),
          ...(content !== undefined
            ? { content: (content ?? undefined) as Prisma.InputJsonValue | undefined }
            : {}),
          ...(dto.isVisible !== undefined ? { isVisible: dto.isVisible } : {}),
        },
        include: { media: { select: { storageKey: true } } },
      });

      await tx.page.update({
        where: { id: page.id },
        data: { updatedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'PageSection',
          entityId: updated.id,
          metadata: { pageKey: pageDef.pageKey, sectionKey: secDef.sectionKey },
        },
      });

      return {
        sectionKey: updated.sectionKey,
        title: updated.title,
        subtitle: updated.subtitle,
        body: updated.body,
        ctaLabel: updated.ctaLabel,
        ctaHref: updated.ctaHref,
        mediaId: updated.mediaId,
        mediaUrl: this.resolveMediaUrl(updated.media?.storageKey),
        content: updated.content,
        isVisible: updated.isVisible,
      };
    });
  }

  async publishPage(
    site: ResolvedSiteContext,
    actorId: string,
    pageKey: string,
    dto: PublishPageDto,
  ) {
    this.assertSkdEmpireScope(site);
    const def = this.getRegistryPage(pageKey);
    await this.importInitialPages(site.id);

    const page = await this.prisma.page.findUniqueOrThrow({
      where: { siteId_slug: { siteId: site.id, slug: def.pageKey } },
      include: {
        sections: {
          include: { media: { select: { storageKey: true } } },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });

    const snapshot: PageSnapshot = {
      pageKey: def.pageKey,
      routePath: def.routePath,
      title: page.title,
      sections: this.serializeDraftSections(page.sections),
    };

    return this.prisma.$transaction(async (tx) => {
      const latest = await tx.contentRevision.findFirst({
        where: { entityType: 'PAGE', entityId: page.id },
        orderBy: { version: 'desc' },
        select: { version: true },
      });
      const nextVersion = (latest?.version ?? 0) + 1;

      await tx.contentRevision.updateMany({
        where: { entityType: 'PAGE', entityId: page.id, isPublishedSnapshot: true },
        data: { isPublishedSnapshot: false },
      });

      const revision = await tx.contentRevision.create({
        data: {
          siteId: site.id,
          entityType: 'PAGE',
          entityId: page.id,
          pageId: page.id,
          version: nextVersion,
          publishStatus: 'PUBLISHED',
          isPublishedSnapshot: true,
          changeSummary: dto.changeSummary?.trim() || 'Published page updates',
          createdById: actorId,
          snapshot: snapshot as unknown as Prisma.InputJsonValue,
        },
      });

      const updatedPage = await tx.page.update({
        where: { id: page.id },
        data: { publishStatus: 'PUBLISHED', publishedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'PUBLISH',
          entityType: 'Page',
          entityId: page.id,
          metadata: { pageKey: def.pageKey, version: nextVersion },
        },
      });

      return {
        pageKey: def.pageKey,
        routePath: def.routePath,
        version: revision.version,
        publishedAt: updatedPage.publishedAt?.toISOString() ?? null,
      };
    });
  }

  async getRevisions(site: ResolvedSiteContext, pageKey: string) {
    this.assertSkdEmpireScope(site);
    const def = this.getRegistryPage(pageKey);
    const page = await this.prisma.page.findUnique({
      where: { siteId_slug: { siteId: site.id, slug: def.pageKey } },
      select: { id: true },
    });
    if (!page) {
      return { revisions: [] };
    }

    const revisions = await this.prisma.contentRevision.findMany({
      where: { entityType: 'PAGE', entityId: page.id },
      orderBy: { version: 'desc' },
      take: 30,
      include: {
        createdBy: { select: { id: true, fullName: true, email: true } },
      },
    });

    return {
      revisions: revisions.map((r) => ({
        id: r.id,
        version: r.version,
        publishStatus: r.publishStatus,
        isPublishedSnapshot: r.isPublishedSnapshot,
        changeSummary: r.changeSummary,
        createdBy: r.createdBy,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async restoreRevision(
    site: ResolvedSiteContext,
    actorId: string,
    pageKey: string,
    dto: RestorePageRevisionDto,
  ) {
    this.assertSkdEmpireScope(site);
    const def = this.getRegistryPage(pageKey);
    const page = await this.prisma.page.findUniqueOrThrow({
      where: { siteId_slug: { siteId: site.id, slug: def.pageKey } },
    });

    const revision = await this.prisma.contentRevision.findFirst({
      where: { id: dto.revisionId, entityType: 'PAGE', entityId: page.id },
    });
    if (!revision) {
      throw new NotFoundException('Revision not found for this page');
    }

    const snap = revision.snapshot as unknown as PageSnapshot;

    await this.prisma.$transaction(async (tx) => {
      for (const sec of snap.sections) {
        await tx.pageSection.updateMany({
          where: { pageId: page.id, sectionKey: sec.sectionKey },
          data: {
            title: sec.title,
            subtitle: sec.subtitle,
            body: sec.body,
            ctaLabel: sec.ctaLabel,
            ctaHref: sec.ctaHref,
            mediaId: sec.mediaId,
            content: (sec.content ?? undefined) as Prisma.InputJsonValue | undefined,
            isVisible: sec.isVisible,
          },
        });
      }

      await tx.page.update({
        where: { id: page.id },
        data: { updatedAt: new Date() },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'ROLLBACK',
          entityType: 'Page',
          entityId: page.id,
          metadata: { pageKey: def.pageKey, restoredVersion: revision.version },
        },
      });
    });

    return {
      restoredVersion: revision.version,
      message: 'Revision restored into draft. Preview and publish when ready.',
    };
  }

  async getPreviewPage(site: ResolvedSiteContext, pageKey: string) {
    this.assertSkdEmpireScope(site);
    const page = await this.getPage(site, pageKey);
    const sections: Record<string, SnapshotSection> = {};
    for (const sec of page.sections) {
      sections[sec.sectionKey] = sec.data as SnapshotSection;
    }
    return {
      pageKey: page.pageKey,
      routePath: page.routePath,
      title: page.title,
      isPreview: true,
      sections,
    };
  }

  async getPublicPage(siteKey: string, pageKey: string) {
    if (siteKey !== SKD_EMPIRE_SITE_KEY) {
      throw new NotFoundException(`Site "${siteKey}" not found`);
    }
    const def = CONTROLLED_PAGE_REGISTRY.find((p) => p.pageKey === pageKey);
    if (!def) {
      throw new NotFoundException(`Page "${pageKey}" not found`);
    }

    const site = await this.prisma.site.findUnique({
      where: { key: siteKey },
      select: { id: true, isActive: true },
    });
    if (!site || !site.isActive) {
      throw new NotFoundException(`Active site "${siteKey}" not found`);
    }

    const page = await this.prisma.page.findUnique({
      where: { siteId_slug: { siteId: site.id, slug: def.pageKey } },
      include: {
        revisions: {
          where: { isPublishedSnapshot: true, publishStatus: 'PUBLISHED' },
          take: 1,
          orderBy: { version: 'desc' },
        },
      },
    });

    const publishedSnap =
      (page?.revisions[0]?.snapshot as unknown as PageSnapshot | undefined) ?? null;

    if (!publishedSnap) {
      return {
        pageKey: def.pageKey,
        routePath: def.routePath,
        title: def.title,
        sections: {},
      };
    }

    const sections: Record<string, SnapshotSection> = {};
    for (const sec of publishedSnap.sections) {
      sections[sec.sectionKey] = sec;
    }

    return {
      pageKey: def.pageKey,
      routePath: def.routePath,
      title: publishedSnap.title,
      sections,
    };
  }
}
