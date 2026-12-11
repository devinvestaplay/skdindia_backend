import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ResolvedSiteContext } from '../auth/auth.types.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  CreateTestimonialDto,
  ListTestimonialsQueryDto,
  ReorderTestimonialsDto,
  UpdateTestimonialDto,
} from './dto/testimonials.dto.js';

const SKD_EMPIRE_SITE_KEY = 'skd-empire';
const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{11}$/;

export function extractYouTubeVideoId(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let candidate: string | null = null;

  if (host === 'youtu.be') {
    candidate = parsed.pathname.split('/').filter(Boolean)[0] ?? null;
  } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    if (parsed.pathname === '/watch') {
      candidate = parsed.searchParams.get('v');
    } else if (parsed.pathname.startsWith('/shorts/')) {
      candidate = parsed.pathname.split('/')[2] ?? null;
    } else if (parsed.pathname.startsWith('/embed/')) {
      candidate = parsed.pathname.split('/')[2] ?? null;
    }
  }

  if (!candidate || !YOUTUBE_ID_REGEX.test(candidate)) {
    return null;
  }
  return candidate;
}

@Injectable()
export class TestimonialsService {
  constructor(private readonly prisma: PrismaService) {}

  private assertSkdEmpireScope(site: ResolvedSiteContext) {
    if (site.key !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `Testimonials Management is restricted to "${SKD_EMPIRE_SITE_KEY}" in Phase 9`,
      );
    }
  }

  private resolveMediaUrl(storageKey: string | null | undefined): string | null {
    if (!storageKey) return null;
    return `/api/cms-media/${storageKey.replace(/^\/+/, '')}`;
  }

  private async validateImageMedia(
    siteId: string,
    mediaId: string | null | undefined,
    label: string,
  ): Promise<string | null> {
    if (!mediaId) return null;
    const media = await this.prisma.mediaAsset.findFirst({
      where: { id: mediaId, siteId },
      select: { id: true, mimeType: true },
    });
    if (!media) {
      throw new BadRequestException(`${label} does not belong to this site`);
    }
    if (!media.mimeType.startsWith('image/')) {
      throw new BadRequestException(`${label} must be an image asset`);
    }
    return media.id;
  }

  private async resolveProjectAssociation(
    siteId: string,
    projectId: string | null | undefined,
    explicitProjectName: string | null | undefined,
  ): Promise<{ projectId: string | null; projectName: string | null }> {
    if (!projectId) {
      return {
        projectId: null,
        projectName: explicitProjectName?.trim() || null,
      };
    }
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        projectSites: { some: { siteId } },
      },
      select: { id: true, name: true },
    });
    if (!project) {
      throw new BadRequestException('Selected project does not belong to this site');
    }
    return {
      projectId: project.id,
      projectName: explicitProjectName?.trim() || project.name,
    };
  }

  private parseYouTubeFields(
    testimonialType: 'TEXT' | 'IMAGE' | 'VIDEO',
    rawVideoUrl: string | null | undefined,
  ) {
    if (testimonialType !== 'VIDEO') {
      return {
        videoSourceType: null,
        videoUrl: null,
        youtubeVideoId: null,
      };
    }
    const trimmed = rawVideoUrl?.trim();
    if (!trimmed) {
      throw new BadRequestException('A valid YouTube URL is required for video testimonials');
    }
    const videoId = extractYouTubeVideoId(trimmed);
    if (!videoId) {
      throw new BadRequestException(
        'Invalid YouTube URL. Supported formats: youtube.com/watch?v=, youtu.be/, youtube.com/shorts/, youtube.com/embed/',
      );
    }
    return {
      videoSourceType: 'YOUTUBE' as const,
      videoUrl: `https://www.youtube.com/watch?v=${videoId}`,
      youtubeVideoId: videoId,
    };
  }

  private mapAdminTestimonial(record: {
    id: string;
    customerName: string;
    designation: string | null;
    customerLocation: string | null;
    projectId: string | null;
    projectName: string | null;
    quote: string;
    testimonialType: 'TEXT' | 'IMAGE' | 'VIDEO';
    photoMediaId: string | null;
    videoSourceType: string | null;
    videoUrl: string | null;
    youtubeVideoId: string | null;
    videoThumbnailMediaId: string | null;
    isFeatured: boolean;
    consentGiven: boolean;
    consentSource: string | null;
    publishStatus: string;
    sortOrder: number;
    publishedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    project: { id: string; name: string; slug: string; publishStatus: string } | null;
    photoMedia: { id: string; storageKey: string; fileName: string } | null;
    videoThumbnailMedia: { id: string; storageKey: string; fileName: string } | null;
  }) {
    const youtubeThumb = record.youtubeVideoId
      ? `https://i.ytimg.com/vi/${record.youtubeVideoId}/hqdefault.jpg`
      : null;

    return {
      id: record.id,
      customerName: record.customerName,
      designation: record.designation,
      customerLocation: record.customerLocation,
      projectId: record.projectId,
      projectName: record.projectName,
      project: record.project,
      quote: record.quote,
      testimonialType: record.testimonialType,
      photoMediaId: record.photoMediaId,
      photoUrl: this.resolveMediaUrl(record.photoMedia?.storageKey),
      videoSourceType: record.videoSourceType,
      videoUrl: record.videoUrl,
      youtubeVideoId: record.youtubeVideoId,
      embedUrl: record.youtubeVideoId
        ? `https://www.youtube-nocookie.com/embed/${record.youtubeVideoId}?rel=0`
        : null,
      videoThumbnailMediaId: record.videoThumbnailMediaId,
      videoThumbnailUrl:
        this.resolveMediaUrl(record.videoThumbnailMedia?.storageKey) ?? youtubeThumb,
      isFeatured: record.isFeatured,
      consentGiven: record.consentGiven,
      consentSource: record.consentSource,
      publishStatus: record.publishStatus,
      sortOrder: record.sortOrder,
      publishedAt: record.publishedAt?.toISOString() ?? null,
      createdAt: record.createdAt.toISOString(),
      updatedAt: record.updatedAt.toISOString(),
    };
  }

  async listTestimonials(site: ResolvedSiteContext, query: ListTestimonialsQueryDto) {
    this.assertSkdEmpireScope(site);

    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const where: Record<string, unknown> = { siteId: site.id };

    if (query.status) {
      where.publishStatus = query.status;
    }
    if (query.type) {
      where.testimonialType = query.type;
    }
    if (query.projectId) {
      where.projectId = query.projectId;
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      where.OR = [
        { customerName: { contains: term, mode: 'insensitive' } },
        { designation: { contains: term, mode: 'insensitive' } },
        { customerLocation: { contains: term, mode: 'insensitive' } },
        { projectName: { contains: term, mode: 'insensitive' } },
        { quote: { contains: term, mode: 'insensitive' } },
      ];
    }

    const [
      total,
      items,
      totalAll,
      publishedCount,
      draftCount,
      videoCount,
      projects,
      mediaAssets,
    ] = await Promise.all([
      this.prisma.testimonial.count({ where }),
      this.prisma.testimonial.findMany({
        where,
        include: {
          project: { select: { id: true, name: true, slug: true, publishStatus: true } },
          photoMedia: { select: { id: true, storageKey: true, fileName: true } },
          videoThumbnailMedia: { select: { id: true, storageKey: true, fileName: true } },
        },
        orderBy: [{ sortOrder: 'asc' }, { updatedAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.testimonial.count({ where: { siteId: site.id } }),
      this.prisma.testimonial.count({
        where: { siteId: site.id, publishStatus: 'PUBLISHED' },
      }),
      this.prisma.testimonial.count({
        where: { siteId: site.id, publishStatus: 'DRAFT' },
      }),
      this.prisma.testimonial.count({
        where: { siteId: site.id, testimonialType: 'VIDEO' },
      }),
      this.prisma.project.findMany({
        where: { projectSites: { some: { siteId: site.id } } },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        select: { id: true, name: true, slug: true, publishStatus: true },
      }),
      this.prisma.mediaAsset.findMany({
        where: { siteId: site.id, mimeType: { startsWith: 'image/' } },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: { id: true, fileName: true, storageKey: true, altText: true },
      }),
    ]);

    return {
      summary: {
        total: totalAll,
        published: publishedCount,
        draft: draftCount,
        video: videoCount,
      },
      items: items.map((item) => this.mapAdminTestimonial(item)),
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      projects,
      mediaOptions: mediaAssets.map((m) => ({
        id: m.id,
        fileName: m.fileName,
        url: this.resolveMediaUrl(m.storageKey) ?? '',
        altText: m.altText,
      })),
    };
  }

  async getTestimonial(site: ResolvedSiteContext, id: string) {
    this.assertSkdEmpireScope(site);
    const record = await this.prisma.testimonial.findFirst({
      where: { id, siteId: site.id },
      include: {
        project: { select: { id: true, name: true, slug: true, publishStatus: true } },
        photoMedia: { select: { id: true, storageKey: true, fileName: true } },
        videoThumbnailMedia: { select: { id: true, storageKey: true, fileName: true } },
      },
    });
    if (!record) {
      throw new NotFoundException(`Testimonial "${id}" not found`);
    }
    return this.mapAdminTestimonial(record);
  }

  async createTestimonial(
    site: ResolvedSiteContext,
    actorId: string,
    dto: CreateTestimonialDto,
  ) {
    this.assertSkdEmpireScope(site);

    const testimonialType = dto.testimonialType ?? 'TEXT';
    const [photoMediaId, videoThumbnailMediaId, projectAssoc] = await Promise.all([
      this.validateImageMedia(site.id, dto.photoMediaId, 'Customer photo'),
      this.validateImageMedia(site.id, dto.videoThumbnailMediaId, 'Video thumbnail'),
      this.resolveProjectAssociation(site.id, dto.projectId, dto.projectName),
    ]);
    const yt = this.parseYouTubeFields(testimonialType, dto.videoUrl);

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.testimonial.create({
        data: {
          siteId: site.id,
          projectId: projectAssoc.projectId,
          projectName: projectAssoc.projectName,
          customerName: dto.customerName.trim(),
          designation: dto.designation?.trim() || null,
          customerLocation: dto.customerLocation?.trim() || null,
          quote: dto.quote.trim(),
          testimonialType,
          photoMediaId,
          videoSourceType: yt.videoSourceType,
          videoUrl: yt.videoUrl,
          youtubeVideoId: yt.youtubeVideoId,
          videoThumbnailMediaId,
          isFeatured: dto.isFeatured ?? false,
          sortOrder: dto.sortOrder ?? 0,
          consentGiven: dto.consentGiven ?? false,
          consentSource: dto.consentSource?.trim() || null,
          publishStatus: 'DRAFT',
        },
        include: {
          project: { select: { id: true, name: true, slug: true, publishStatus: true } },
          photoMedia: { select: { id: true, storageKey: true, fileName: true } },
          videoThumbnailMedia: { select: { id: true, storageKey: true, fileName: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'CREATE',
          entityType: 'Testimonial',
          entityId: created.id,
          metadata: {
            customerName: created.customerName,
            testimonialType: created.testimonialType,
          },
        },
      });

      return this.mapAdminTestimonial(created);
    });
  }

  async updateTestimonial(
    site: ResolvedSiteContext,
    actorId: string,
    id: string,
    dto: UpdateTestimonialDto,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.prisma.testimonial.findFirst({
      where: { id, siteId: site.id },
    });
    if (!existing) {
      throw new NotFoundException(`Testimonial "${id}" not found`);
    }

    const nextType = dto.testimonialType ?? existing.testimonialType;
    const nextVideoUrl =
      dto.videoUrl !== undefined ? dto.videoUrl : existing.videoUrl;
    const yt = this.parseYouTubeFields(nextType, nextVideoUrl);

    const photoMediaId =
      dto.photoMediaId !== undefined
        ? await this.validateImageMedia(site.id, dto.photoMediaId, 'Customer photo')
        : existing.photoMediaId;

    const videoThumbnailMediaId =
      dto.videoThumbnailMediaId !== undefined
        ? await this.validateImageMedia(
            site.id,
            dto.videoThumbnailMediaId,
            'Video thumbnail',
          )
        : existing.videoThumbnailMediaId;

    const projectAssoc =
      dto.projectId !== undefined || dto.projectName !== undefined
        ? await this.resolveProjectAssociation(
            site.id,
            dto.projectId !== undefined ? dto.projectId : existing.projectId,
            dto.projectName !== undefined ? dto.projectName : existing.projectName,
          )
        : { projectId: existing.projectId, projectName: existing.projectName };

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.testimonial.update({
        where: { id: existing.id },
        data: {
          ...(dto.customerName !== undefined
            ? { customerName: dto.customerName.trim() }
            : {}),
          ...(dto.designation !== undefined
            ? { designation: dto.designation?.trim() || null }
            : {}),
          ...(dto.customerLocation !== undefined
            ? { customerLocation: dto.customerLocation?.trim() || null }
            : {}),
          ...(dto.quote !== undefined ? { quote: dto.quote.trim() } : {}),
          testimonialType: nextType,
          photoMediaId,
          videoSourceType: yt.videoSourceType,
          videoUrl: yt.videoUrl,
          youtubeVideoId: yt.youtubeVideoId,
          videoThumbnailMediaId,
          projectId: projectAssoc.projectId,
          projectName: projectAssoc.projectName,
          ...(dto.isFeatured !== undefined ? { isFeatured: dto.isFeatured } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          ...(dto.consentGiven !== undefined ? { consentGiven: dto.consentGiven } : {}),
          ...(dto.consentSource !== undefined
            ? { consentSource: dto.consentSource?.trim() || null }
            : {}),
        },
        include: {
          project: { select: { id: true, name: true, slug: true, publishStatus: true } },
          photoMedia: { select: { id: true, storageKey: true, fileName: true } },
          videoThumbnailMedia: { select: { id: true, storageKey: true, fileName: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'Testimonial',
          entityId: updated.id,
          metadata: { customerName: updated.customerName },
        },
      });

      return this.mapAdminTestimonial(updated);
    });
  }

  async publishTestimonial(site: ResolvedSiteContext, actorId: string, id: string) {
    this.assertSkdEmpireScope(site);
    const existing = await this.prisma.testimonial.findFirst({
      where: { id, siteId: site.id },
    });
    if (!existing) {
      throw new NotFoundException(`Testimonial "${id}" not found`);
    }
    if (!existing.consentGiven) {
      throw new BadRequestException(
        'Customer consent must be confirmed before publishing this testimonial.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.testimonial.update({
        where: { id: existing.id },
        data: {
          publishStatus: 'PUBLISHED',
          publishedAt: existing.publishedAt ?? new Date(),
        },
        include: {
          project: { select: { id: true, name: true, slug: true, publishStatus: true } },
          photoMedia: { select: { id: true, storageKey: true, fileName: true } },
          videoThumbnailMedia: { select: { id: true, storageKey: true, fileName: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'PUBLISH',
          entityType: 'Testimonial',
          entityId: updated.id,
          metadata: { customerName: updated.customerName },
        },
      });

      return this.mapAdminTestimonial(updated);
    });
  }

  async unpublishTestimonial(site: ResolvedSiteContext, actorId: string, id: string) {
    this.assertSkdEmpireScope(site);
    const existing = await this.prisma.testimonial.findFirst({
      where: { id, siteId: site.id },
    });
    if (!existing) {
      throw new NotFoundException(`Testimonial "${id}" not found`);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.testimonial.update({
        where: { id: existing.id },
        data: { publishStatus: 'DRAFT' },
        include: {
          project: { select: { id: true, name: true, slug: true, publishStatus: true } },
          photoMedia: { select: { id: true, storageKey: true, fileName: true } },
          videoThumbnailMedia: { select: { id: true, storageKey: true, fileName: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UNPUBLISH',
          entityType: 'Testimonial',
          entityId: updated.id,
          metadata: { customerName: updated.customerName },
        },
      });

      return this.mapAdminTestimonial(updated);
    });
  }

  async archiveTestimonial(site: ResolvedSiteContext, actorId: string, id: string) {
    this.assertSkdEmpireScope(site);
    const existing = await this.prisma.testimonial.findFirst({
      where: { id, siteId: site.id },
    });
    if (!existing) {
      throw new NotFoundException(`Testimonial "${id}" not found`);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.testimonial.update({
        where: { id: existing.id },
        data: { publishStatus: 'ARCHIVED' },
        include: {
          project: { select: { id: true, name: true, slug: true, publishStatus: true } },
          photoMedia: { select: { id: true, storageKey: true, fileName: true } },
          videoThumbnailMedia: { select: { id: true, storageKey: true, fileName: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'ARCHIVE',
          entityType: 'Testimonial',
          entityId: updated.id,
          metadata: { customerName: updated.customerName },
        },
      });

      return this.mapAdminTestimonial(updated);
    });
  }

  async reorderTestimonials(
    site: ResolvedSiteContext,
    actorId: string,
    dto: ReorderTestimonialsDto,
  ) {
    this.assertSkdEmpireScope(site);
    const found = await this.prisma.testimonial.findMany({
      where: { siteId: site.id, id: { in: dto.orderedIds } },
      select: { id: true },
    });
    if (found.length !== dto.orderedIds.length) {
      throw new BadRequestException('One or more testimonial IDs are invalid for this site');
    }

    await this.prisma.$transaction(async (tx) => {
      for (let i = 0; i < dto.orderedIds.length; i++) {
        await tx.testimonial.update({
          where: { id: dto.orderedIds[i] },
          data: { sortOrder: i },
        });
      }
      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'Testimonial',
          metadata: { reorderedCount: dto.orderedIds.length },
        },
      });
    });

    return { reordered: dto.orderedIds.length };
  }

  async getPublicTestimonials(siteKey: string, projectSlug?: string) {
    if (siteKey !== SKD_EMPIRE_SITE_KEY) {
      throw new NotFoundException(`Site "${siteKey}" not found`);
    }
    const site = await this.prisma.site.findUnique({
      where: { key: siteKey },
      select: { id: true, isActive: true },
    });
    if (!site || !site.isActive) {
      throw new NotFoundException(`Active site "${siteKey}" not found`);
    }

    const [totalCount, published] = await Promise.all([
      this.prisma.testimonial.count({ where: { siteId: site.id } }),
      this.prisma.testimonial.findMany({
        where: {
          siteId: site.id,
          publishStatus: 'PUBLISHED',
          ...(projectSlug
            ? {
                project: {
                  slug: projectSlug,
                  publishStatus: 'PUBLISHED',
                },
              }
            : {}),
        },
        include: {
          project: { select: { name: true, slug: true, publishStatus: true } },
          photoMedia: { select: { storageKey: true } },
          videoThumbnailMedia: { select: { storageKey: true } },
        },
        orderBy: [{ isFeatured: 'desc' }, { sortOrder: 'asc' }, { publishedAt: 'desc' }],
      }),
    ]);

    return {
      totalCount,
      testimonials: published.map((t) => {
        const publishedProject =
          t.project && t.project.publishStatus === 'PUBLISHED' ? t.project : null;
        const youtubeThumb = t.youtubeVideoId
          ? `https://i.ytimg.com/vi/${t.youtubeVideoId}/hqdefault.jpg`
          : null;

        return {
          id: t.id,
          customerName: t.customerName,
          designation: t.designation,
          customerLocation: t.customerLocation,
          projectName: publishedProject?.name ?? t.projectName ?? 'SKD Empire',
          projectSlug: publishedProject?.slug ?? null,
          quote: t.quote,
          testimonialType: t.testimonialType,
          photoUrl: this.resolveMediaUrl(t.photoMedia?.storageKey),
          youtubeVideoId: t.youtubeVideoId,
          embedUrl: t.youtubeVideoId
            ? `https://www.youtube-nocookie.com/embed/${t.youtubeVideoId}?rel=0`
            : null,
          thumbnailUrl:
            this.resolveMediaUrl(t.videoThumbnailMedia?.storageKey) ?? youtubeThumb,
          isFeatured: t.isFeatured,
          sortOrder: t.sortOrder,
          publishedAt: t.publishedAt?.toISOString() ?? null,
        };
      }),
    };
  }
}
