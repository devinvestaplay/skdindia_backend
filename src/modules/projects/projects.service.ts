import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { MediaType, Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ResolvedSiteContext } from '../auth/auth.types.js';
import type { ListProjectsQueryDto } from './dto/list-projects-query.dto.js';
import type {
  CreateExternalMediaDto,
  UpdateProjectDocumentsDto,
  UpdateProjectVideosDto,
} from './dto/project-media.dto.js';
import type {
  CreateProjectDto,
  UpdateGalleryDto,
  UpdateHighlightsDto,
  UpdateProjectDto,
  UpdateSectorDetailsDto,
} from './dto/project-payload.dto.js';
import { extractYouTubeVideoId } from './utils/youtube.util.js';

export const SKD_EMPIRE_SITE_KEY = 'skd-empire';

export interface UploadedFilePayload {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const PROJECT_DETAIL_INCLUDE = {
  coverMedia: {
    select: {
      id: true,
      fileName: true,
      mimeType: true,
      mediaType: true,
      publicUrl: true,
      altText: true,
      width: true,
      height: true,
    },
  },
  projectSites: {
    select: {
      id: true,
      siteId: true,
      isPrimary: true,
      isFeatured: true,
      displayOrder: true,
    },
  },
  highlights: {
    orderBy: { sortOrder: 'asc' as const },
    select: {
      id: true,
      text: true,
      sortOrder: true,
    },
  },
  sectorDetail: {
    include: {
      infoCards: {
        orderBy: { sortOrder: 'asc' as const },
        select: {
          id: true,
          label: true,
          value: true,
          detail: true,
          sortOrder: true,
        },
      },
      keyHighlights: {
        orderBy: { sortOrder: 'asc' as const },
        select: {
          id: true,
          text: true,
          sortOrder: true,
        },
      },
    },
  },
  galleryItems: {
    orderBy: { sortOrder: 'asc' as const },
    select: {
      id: true,
      mediaId: true,
      altText: true,
      caption: true,
      sortOrder: true,
      media: {
        select: {
          id: true,
          fileName: true,
          mimeType: true,
          mediaType: true,
          publicUrl: true,
          altText: true,
          width: true,
          height: true,
        },
      },
    },
  },
  videos: {
    orderBy: { sortOrder: 'asc' as const },
    select: {
      id: true,
      mediaId: true,
      sourceType: true,
      title: true,
      videoUrl: true,
      youtubeVideoId: true,
      autoplay: true,
      muted: true,
      loop: true,
      startSeconds: true,
      durationSeconds: true,
      showControls: true,
      sortOrder: true,
    },
  },
  documents: {
    orderBy: { sortOrder: 'asc' as const },
    select: {
      id: true,
      mediaId: true,
      title: true,
      downloadLabel: true,
      documentUrl: true,
      isVisible: true,
      sortOrder: true,
    },
  },
} satisfies Prisma.ProjectInclude;

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  private assertSkdEmpireScope(site: ResolvedSiteContext): void {
    if (site.key !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `Projects management is currently scoped exclusively to "${SKD_EMPIRE_SITE_KEY}"`,
      );
    }
  }

  async listProjects(site: ResolvedSiteContext, query: ListProjectsQueryDto) {
    this.assertSkdEmpireScope(site);

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;
    const search = query.search?.trim();

    const where: Prisma.ProjectWhereInput = {
      projectSites: { some: { siteId: site.id } },
      ...(query.category ? { category: query.category } : {}),
      ...(query.lifecycleStatus ? { lifecycleStatus: query.lifecycleStatus } : {}),
      ...(query.publishStatus ? { publishStatus: query.publishStatus } : {}),
      ...(query.featured !== undefined ? { isFeatured: query.featured } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { slug: { contains: search, mode: 'insensitive' } },
              { location: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.project.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ sortOrder: 'asc' }, { updatedAt: 'desc' }],
        select: {
          id: true,
          slug: true,
          name: true,
          location: true,
          category: true,
          lifecycleStatus: true,
          statusLabel: true,
          publishStatus: true,
          isFeatured: true,
          isFlagship: true,
          sortOrder: true,
          publishedAt: true,
          createdAt: true,
          updatedAt: true,
          coverMedia: {
            select: {
              id: true,
              publicUrl: true,
              altText: true,
            },
          },
          _count: {
            select: {
              highlights: true,
              galleryItems: true,
              enquiries: true,
            },
          },
        },
      }),
      this.prisma.project.count({ where }),
    ]);

    return {
      site,
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async listMediaOptions(site: ResolvedSiteContext) {
    this.assertSkdEmpireScope(site);

    const items = await this.prisma.mediaAsset.findMany({
      where: {
        OR: [{ siteId: site.id }, { isShared: true }],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        fileName: true,
        mimeType: true,
        mediaType: true,
        publicUrl: true,
        altText: true,
        width: true,
        height: true,
        isShared: true,
      },
    });

    return { site, items };
  }

  async getProject(site: ResolvedSiteContext, projectId: string) {
    this.assertSkdEmpireScope(site);
    const project = await this.findProjectOrThrow(site.id, projectId);

    const publishedRevision = await this.prisma.contentRevision.findFirst({
      where: {
        entityType: 'PROJECT',
        entityId: project.id,
        isPublishedSnapshot: true,
      },
      orderBy: { version: 'desc' },
      select: {
        id: true,
        version: true,
        createdAt: true,
      },
    });

    return {
      ...project,
      hasPublishedSnapshot: Boolean(publishedRevision),
      publishedRevision,
    };
  }

  async createProject(
    site: ResolvedSiteContext,
    actorId: string,
    dto: CreateProjectDto,
  ) {
    this.assertSkdEmpireScope(site);

    const existingSlug = await this.prisma.project.findUnique({
      where: { slug: dto.slug },
      select: { id: true },
    });
    if (existingSlug) {
      throw new ConflictException(`Project with slug "${dto.slug}" already exists`);
    }

    const mediaIdsToCheck = [
      ...(dto.coverMediaId ? [dto.coverMediaId] : []),
      ...(dto.galleryItems?.map((g) => g.mediaId) ?? []),
    ];
    await this.validateMediaAccess(site.id, mediaIdsToCheck);

    const created = await this.prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: {
          slug: dto.slug,
          name: dto.name,
          location: dto.location ?? null,
          category: dto.category,
          lifecycleStatus: dto.lifecycleStatus ?? 'UPCOMING',
          statusLabel: dto.statusLabel ?? null,
          publishStatus: 'DRAFT',
          shortSummary: dto.shortSummary ?? null,
          description: dto.description ?? null,
          overview: dto.overview ?? null,
          completionYear: dto.completionYear ?? null,
          coverMediaId: dto.coverMediaId ?? null,
          isFeatured: dto.isFeatured ?? false,
          isFlagship: dto.isFlagship ?? false,
          sortOrder: dto.sortOrder ?? 0,
          projectSites: {
            create: {
              siteId: site.id,
              isPrimary: true,
              isFeatured: dto.isFeatured ?? false,
              displayOrder: dto.sortOrder ?? 0,
            },
          },
          ...(dto.highlights && dto.highlights.length > 0
            ? {
                highlights: {
                  create: dto.highlights.map((h, idx) => ({
                    text: h.text,
                    sortOrder: h.sortOrder ?? idx,
                  })),
                },
              }
            : {}),
          ...(dto.sectorDetail
            ? {
                sectorDetail: {
                  create: {
                    eyebrow: dto.sectorDetail.eyebrow ?? null,
                    heading: dto.sectorDetail.heading ?? null,
                    description: dto.sectorDetail.description ?? null,
                    verificationNote: dto.sectorDetail.verificationNote ?? null,
                    ...(dto.sectorDetail.infoCards &&
                    dto.sectorDetail.infoCards.length > 0
                      ? {
                          infoCards: {
                            create: dto.sectorDetail.infoCards.map((c, idx) => ({
                              label: c.label,
                              value: c.value,
                              detail: c.detail ?? null,
                              sortOrder: c.sortOrder ?? idx,
                            })),
                          },
                        }
                      : {}),
                    ...(dto.sectorDetail.keyHighlights &&
                    dto.sectorDetail.keyHighlights.length > 0
                      ? {
                          keyHighlights: {
                            create: dto.sectorDetail.keyHighlights.map((k, idx) => ({
                              text: k.text,
                              sortOrder: k.sortOrder ?? idx,
                            })),
                          },
                        }
                      : {}),
                  },
                },
              }
            : {}),
          ...(dto.galleryItems && dto.galleryItems.length > 0
            ? {
                galleryItems: {
                  create: dto.galleryItems.map((g, idx) => ({
                    mediaId: g.mediaId,
                    altText: g.altText ?? null,
                    caption: g.caption ?? null,
                    sortOrder: g.sortOrder ?? idx,
                  })),
                },
              }
            : {}),
        },
        include: PROJECT_DETAIL_INCLUDE,
      });

      await this.recordRevision(tx, {
        siteId: site.id,
        projectId: project.id,
        actorId,
        publishStatus: 'DRAFT',
        isPublishedSnapshot: false,
        snapshot: project,
        changeSummary: 'Initial draft created',
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'CREATE',
          entityType: 'Project',
          entityId: project.id,
          metadata: { slug: project.slug, name: project.name },
        },
      });

      return project;
    });

    return created;
  }

  async updateProjectDraft(
    site: ResolvedSiteContext,
    actorId: string,
    projectId: string,
    dto: UpdateProjectDto,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.findProjectOrThrow(site.id, projectId);

    if (dto.slug && dto.slug !== existing.slug) {
      const slugConflict = await this.prisma.project.findUnique({
        where: { slug: dto.slug },
        select: { id: true },
      });
      if (slugConflict) {
        throw new ConflictException(`Project with slug "${dto.slug}" already exists`);
      }
    }

    if (dto.coverMediaId) {
      await this.validateMediaAccess(site.id, [dto.coverMediaId]);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const project = await tx.project.update({
        where: { id: existing.id },
        data: {
          ...(dto.slug !== undefined ? { slug: dto.slug } : {}),
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.location !== undefined ? { location: dto.location } : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.lifecycleStatus !== undefined
            ? { lifecycleStatus: dto.lifecycleStatus }
            : {}),
          ...(dto.statusLabel !== undefined ? { statusLabel: dto.statusLabel } : {}),
          ...(dto.shortSummary !== undefined ? { shortSummary: dto.shortSummary } : {}),
          ...(dto.description !== undefined ? { description: dto.description } : {}),
          ...(dto.overview !== undefined ? { overview: dto.overview } : {}),
          ...(dto.completionYear !== undefined
            ? { completionYear: dto.completionYear }
            : {}),
          ...(dto.coverMediaId !== undefined ? { coverMediaId: dto.coverMediaId } : {}),
          ...(dto.isFeatured !== undefined ? { isFeatured: dto.isFeatured } : {}),
          ...(dto.isFlagship !== undefined ? { isFlagship: dto.isFlagship } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          publishStatus: 'DRAFT',
        },
        include: PROJECT_DETAIL_INCLUDE,
      });

      if (dto.isFeatured !== undefined || dto.sortOrder !== undefined) {
        await tx.projectSite.updateMany({
          where: { siteId: site.id, projectId: existing.id },
          data: {
            ...(dto.isFeatured !== undefined ? { isFeatured: dto.isFeatured } : {}),
            ...(dto.sortOrder !== undefined ? { displayOrder: dto.sortOrder } : {}),
          },
        });
      }

      await this.recordRevision(tx, {
        siteId: site.id,
        projectId: project.id,
        actorId,
        publishStatus: 'DRAFT',
        isPublishedSnapshot: false,
        snapshot: project,
        changeSummary: 'Saved draft changes',
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'Project',
          entityId: project.id,
          metadata: { slug: project.slug, stage: 'draft' },
        },
      });

      return project;
    });

    return updated;
  }

  async updateHighlights(
    site: ResolvedSiteContext,
    actorId: string,
    projectId: string,
    dto: UpdateHighlightsDto,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.findProjectOrThrow(site.id, projectId);

    return this.prisma.$transaction(async (tx) => {
      await tx.projectHighlight.deleteMany({
        where: { projectId: existing.id },
      });

      if (dto.highlights.length > 0) {
        await tx.projectHighlight.createMany({
          data: dto.highlights.map((h, idx) => ({
            projectId: existing.id,
            text: h.text,
            sortOrder: h.sortOrder ?? idx,
          })),
        });
      }

      const project = await tx.project.update({
        where: { id: existing.id },
        data: { publishStatus: 'DRAFT' },
        include: PROJECT_DETAIL_INCLUDE,
      });

      await this.recordRevision(tx, {
        siteId: site.id,
        projectId: project.id,
        actorId,
        publishStatus: 'DRAFT',
        isPublishedSnapshot: false,
        snapshot: project,
        changeSummary: 'Updated project highlights',
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'ProjectHighlight',
          entityId: project.id,
          metadata: { count: dto.highlights.length },
        },
      });

      return project;
    });
  }

  async updateSectorDetails(
    site: ResolvedSiteContext,
    actorId: string,
    projectId: string,
    dto: UpdateSectorDetailsDto,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.findProjectOrThrow(site.id, projectId);

    return this.prisma.$transaction(async (tx) => {
      await tx.projectSectorDetail.deleteMany({
        where: { projectId: existing.id },
      });

      await tx.projectSectorDetail.create({
        data: {
          projectId: existing.id,
          eyebrow: dto.eyebrow ?? null,
          heading: dto.heading ?? null,
          description: dto.description ?? null,
          verificationNote: dto.verificationNote ?? null,
          ...(dto.infoCards && dto.infoCards.length > 0
            ? {
                infoCards: {
                  create: dto.infoCards.map((c, idx) => ({
                    label: c.label,
                    value: c.value,
                    detail: c.detail ?? null,
                    sortOrder: c.sortOrder ?? idx,
                  })),
                },
              }
            : {}),
          ...(dto.keyHighlights && dto.keyHighlights.length > 0
            ? {
                keyHighlights: {
                  create: dto.keyHighlights.map((k, idx) => ({
                    text: k.text,
                    sortOrder: k.sortOrder ?? idx,
                  })),
                },
              }
            : {}),
        },
      });

      const project = await tx.project.update({
        where: { id: existing.id },
        data: { publishStatus: 'DRAFT' },
        include: PROJECT_DETAIL_INCLUDE,
      });

      await this.recordRevision(tx, {
        siteId: site.id,
        projectId: project.id,
        actorId,
        publishStatus: 'DRAFT',
        isPublishedSnapshot: false,
        snapshot: project,
        changeSummary: 'Updated sector details',
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'ProjectSectorDetail',
          entityId: project.id,
        },
      });

      return project;
    });
  }

  async updateGallery(
    site: ResolvedSiteContext,
    actorId: string,
    projectId: string,
    dto: UpdateGalleryDto,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.findProjectOrThrow(site.id, projectId);

    const mediaIds = [
      ...(dto.coverMediaId ? [dto.coverMediaId] : []),
      ...dto.galleryItems.map((g) => g.mediaId),
    ];
    await this.validateMediaAccess(site.id, mediaIds);

    return this.prisma.$transaction(async (tx) => {
      await tx.projectGalleryItem.deleteMany({
        where: { projectId: existing.id },
      });

      if (dto.galleryItems.length > 0) {
        await tx.projectGalleryItem.createMany({
          data: dto.galleryItems.map((g, idx) => ({
            projectId: existing.id,
            mediaId: g.mediaId,
            altText: g.altText ?? null,
            caption: g.caption ?? null,
            sortOrder: g.sortOrder ?? idx,
          })),
        });
      }

      const project = await tx.project.update({
        where: { id: existing.id },
        data: {
          ...(dto.coverMediaId !== undefined ? { coverMediaId: dto.coverMediaId } : {}),
          publishStatus: 'DRAFT',
        },
        include: PROJECT_DETAIL_INCLUDE,
      });

      await this.recordRevision(tx, {
        siteId: site.id,
        projectId: project.id,
        actorId,
        publishStatus: 'DRAFT',
        isPublishedSnapshot: false,
        snapshot: project,
        changeSummary: 'Updated project gallery associations',
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'ProjectGalleryItem',
          entityId: project.id,
          metadata: { galleryCount: dto.galleryItems.length },
        },
      });

      return project;
    });
  }

  async uploadProjectMedia(
    site: ResolvedSiteContext,
    actorId: string,
    file: UploadedFilePayload | undefined,
  ) {
    this.assertSkdEmpireScope(site);
    if (!file) {
      throw new BadRequestException('File is required');
    }

    const mimeToType: Record<string, MediaType> = {
      'image/jpeg': 'IMAGE',
      'image/png': 'IMAGE',
      'image/webp': 'IMAGE',
      'image/svg+xml': 'SVG',
      'video/mp4': 'VIDEO',
      'video/webm': 'VIDEO',
      'application/pdf': 'DOCUMENT',
    };

    const mediaType = mimeToType[file.mimetype];
    if (!mediaType) {
      throw new BadRequestException(
        `Unsupported file type "${file.mimetype}". Allowed: JPEG, PNG, WebP, SVG, MP4, WebM, PDF.`,
      );
    }

    const maxBytes = mediaType === 'VIDEO' ? 25 * 1024 * 1024 : 10 * 1024 * 1024;
    if (file.size > maxBytes) {
      throw new BadRequestException(
        `File size exceeds limit (${Math.round(maxBytes / (1024 * 1024))} MB max)`,
      );
    }

    const safeExt = extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '');
    const fileId = randomUUID();
    const storedFileName = `${fileId}${safeExt}`;
    const storageKey = `${SKD_EMPIRE_SITE_KEY}/${storedFileName}`;
    const targetDir = join(process.cwd(), 'uploads', SKD_EMPIRE_SITE_KEY);
    await mkdir(targetDir, { recursive: true });
    await writeFile(join(targetDir, storedFileName), file.buffer);

    const publicUrl = `/uploads/${storageKey}`;
    const asset = await this.prisma.mediaAsset.create({
      data: {
        siteId: site.id,
        isShared: false,
        fileName: file.originalname.slice(0, 255),
        mimeType: file.mimetype,
        mediaType,
        sizeBytes: file.size,
        storageKey,
        publicUrl,
        uploadedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        siteId: site.id,
        action: 'CREATE',
        entityType: 'MediaAsset',
        entityId: asset.id,
        metadata: { fileName: asset.fileName, mediaType: asset.mediaType },
      },
    });

    return asset;
  }

  async registerExternalMedia(
    site: ResolvedSiteContext,
    actorId: string,
    dto: CreateExternalMediaDto,
  ) {
    this.assertSkdEmpireScope(site);
    const trimmedUrl = dto.url.trim();
    if (!this.isValidMediaUrl(trimmedUrl)) {
      throw new BadRequestException(
        'Media URL must start with https://, http://, or /',
      );
    }

    const mediaType = dto.mediaType ?? 'IMAGE';
    const derivedName =
      dto.fileName?.trim() ||
      trimmedUrl.split('/').filter(Boolean).pop()?.split('?')[0] ||
      'external-media';

    const mimeByType: Record<MediaType, string> = {
      IMAGE: 'image/external',
      SVG: 'image/svg+xml',
      VIDEO: 'video/external',
      DOCUMENT: 'application/pdf',
    };

    const asset = await this.prisma.mediaAsset.create({
      data: {
        siteId: site.id,
        isShared: false,
        fileName: derivedName.slice(0, 255),
        mimeType: mimeByType[mediaType],
        mediaType,
        sizeBytes: 0,
        storageKey: `external/${SKD_EMPIRE_SITE_KEY}/${randomUUID()}`,
        publicUrl: trimmedUrl,
        altText: dto.altText?.trim() || null,
        uploadedById: actorId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        siteId: site.id,
        action: 'CREATE',
        entityType: 'MediaAsset',
        entityId: asset.id,
        metadata: { source: 'external-url', mediaType: asset.mediaType },
      },
    });

    return asset;
  }

  async updateVideos(
    site: ResolvedSiteContext,
    actorId: string,
    projectId: string,
    dto: UpdateProjectVideosDto,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.findProjectOrThrow(site.id, projectId);

    const mediaIds = dto.videos
      .map((v) => v.mediaId)
      .filter((id): id is string => Boolean(id));
    await this.validateMediaAccess(site.id, mediaIds);

    const normalizedVideos = dto.videos.map((video, idx) => {
      const url = video.videoUrl.trim();
      let youtubeVideoId: string | null = null;

      if (video.sourceType === 'YOUTUBE') {
        youtubeVideoId = extractYouTubeVideoId(url);
        if (!youtubeVideoId) {
          throw new BadRequestException(
            `Invalid YouTube URL at index ${idx}: "${url}"`,
          );
        }
      } else if (video.sourceType === 'DIRECT_URL') {
        if (!this.isValidMediaUrl(url)) {
          throw new BadRequestException(
            `Invalid direct video URL at index ${idx}`,
          );
        }
      } else if (video.sourceType === 'UPLOADED' && !video.mediaId) {
        throw new BadRequestException(
          `Uploaded video at index ${idx} requires a mediaId`,
        );
      }

      return {
        projectId: existing.id,
        mediaId: video.mediaId ?? null,
        sourceType: video.sourceType,
        title: video.title?.trim() || null,
        videoUrl: url,
        youtubeVideoId,
        autoplay: video.autoplay ?? true,
        muted: video.muted ?? true,
        loop: video.loop ?? true,
        startSeconds: video.startSeconds ?? 0,
        durationSeconds: video.durationSeconds === undefined ? 10 : video.durationSeconds,
        showControls: video.showControls ?? false,
        sortOrder: video.sortOrder ?? idx,
      };
    });

    return this.prisma.$transaction(async (tx) => {
      await tx.projectVideo.deleteMany({ where: { projectId: existing.id } });
      if (normalizedVideos.length > 0) {
        await tx.projectVideo.createMany({ data: normalizedVideos });
      }

      const project = await tx.project.update({
        where: { id: existing.id },
        data: { publishStatus: 'DRAFT' },
        include: PROJECT_DETAIL_INCLUDE,
      });

      await this.recordRevision(tx, {
        siteId: site.id,
        projectId: project.id,
        actorId,
        publishStatus: 'DRAFT',
        isPublishedSnapshot: false,
        snapshot: project,
        changeSummary: 'Updated project videos',
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'ProjectVideo',
          entityId: project.id,
          metadata: { videoCount: normalizedVideos.length },
        },
      });

      return project;
    });
  }

  async updateDocuments(
    site: ResolvedSiteContext,
    actorId: string,
    projectId: string,
    dto: UpdateProjectDocumentsDto,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.findProjectOrThrow(site.id, projectId);

    const mediaIds = dto.documents
      .map((d) => d.mediaId)
      .filter((id): id is string => Boolean(id));
    await this.validateMediaAccess(site.id, mediaIds);

    const normalizedDocs = dto.documents.map((doc, idx) => {
      const url = doc.documentUrl.trim();
      if (!this.isValidMediaUrl(url)) {
        throw new BadRequestException(`Invalid document URL at index ${idx}`);
      }
      return {
        projectId: existing.id,
        mediaId: doc.mediaId ?? null,
        title: doc.title.trim(),
        downloadLabel: doc.downloadLabel.trim(),
        documentUrl: url,
        isVisible: doc.isVisible ?? true,
        sortOrder: doc.sortOrder ?? idx,
      };
    });

    return this.prisma.$transaction(async (tx) => {
      await tx.projectDocument.deleteMany({ where: { projectId: existing.id } });
      if (normalizedDocs.length > 0) {
        await tx.projectDocument.createMany({ data: normalizedDocs });
      }

      const project = await tx.project.update({
        where: { id: existing.id },
        data: { publishStatus: 'DRAFT' },
        include: PROJECT_DETAIL_INCLUDE,
      });

      await this.recordRevision(tx, {
        siteId: site.id,
        projectId: project.id,
        actorId,
        publishStatus: 'DRAFT',
        isPublishedSnapshot: false,
        snapshot: project,
        changeSummary: 'Updated project documents',
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'ProjectDocument',
          entityId: project.id,
          metadata: { documentCount: normalizedDocs.length },
        },
      });

      return project;
    });
  }

  private isValidMediaUrl(url: string): boolean {
    if (url.startsWith('/')) {
      return !url.startsWith('//');
    }
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }

  async getPublicProjects(siteKey: string) {
    if (siteKey !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `Public projects API is scoped exclusively to "${SKD_EMPIRE_SITE_KEY}"`,
      );
    }

    const site = await this.prisma.site.findUnique({
      where: { key: SKD_EMPIRE_SITE_KEY },
      select: { id: true, key: true, isActive: true },
    });
    if (!site || !site.isActive) {
      throw new NotFoundException('Active site not found');
    }

    const [publishedRevisions, archivedProjects] = await Promise.all([
      this.prisma.contentRevision.findMany({
        where: {
          siteId: site.id,
          entityType: 'PROJECT',
          isPublishedSnapshot: true,
          project: {
            publishStatus: 'PUBLISHED',
            projectSites: { some: { siteId: site.id } },
          },
        },
        orderBy: { createdAt: 'desc' },
        select: {
          snapshot: true,
          createdAt: true,
        },
      }),
      this.prisma.project.findMany({
        where: {
          publishStatus: 'ARCHIVED',
          projectSites: { some: { siteId: site.id } },
        },
        select: { slug: true },
      }),
    ]);

    const projects = publishedRevisions
      .map((rev) => this.sanitizePublicSnapshot(rev.snapshot, rev.createdAt))
      .sort((a, b) => a.sortOrder - b.sortOrder);

    return {
      site: SKD_EMPIRE_SITE_KEY,
      projects,
      archivedSlugs: archivedProjects.map((p) => p.slug),
    };
  }

  async getPublicProjectBySlug(siteKey: string, slug: string) {
    if (siteKey !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `Public projects API is scoped exclusively to "${SKD_EMPIRE_SITE_KEY}"`,
      );
    }

    const site = await this.prisma.site.findUnique({
      where: { key: SKD_EMPIRE_SITE_KEY },
      select: { id: true, isActive: true },
    });
    if (!site || !site.isActive) {
      throw new NotFoundException('Active site not found');
    }

    const project = await this.prisma.project.findFirst({
      where: {
        slug,
        projectSites: { some: { siteId: site.id } },
      },
      select: {
        id: true,
        publishStatus: true,
      },
    });

    if (!project) {
      return {
        site: SKD_EMPIRE_SITE_KEY,
        status: 'NOT_FOUND' as const,
        project: null,
      };
    }

    if (project.publishStatus === 'ARCHIVED') {
      return {
        site: SKD_EMPIRE_SITE_KEY,
        status: 'ARCHIVED' as const,
        project: null,
      };
    }

    const revision = await this.prisma.contentRevision.findFirst({
      where: {
        siteId: site.id,
        entityType: 'PROJECT',
        entityId: project.id,
        isPublishedSnapshot: true,
      },
      orderBy: { version: 'desc' },
      select: {
        snapshot: true,
        createdAt: true,
      },
    });

    if (!revision) {
      return {
        site: SKD_EMPIRE_SITE_KEY,
        status: 'DRAFT_ONLY' as const,
        project: null,
      };
    }

    return {
      site: SKD_EMPIRE_SITE_KEY,
      status: 'PUBLISHED' as const,
      project: this.sanitizePublicSnapshot(revision.snapshot, revision.createdAt),
    };
  }

  private sanitizePublicSnapshot(snapshot: unknown, publishedAt: Date) {
    const s = snapshot as Record<string, unknown>;
    const coverMedia = s.coverMedia as
      | { publicUrl?: string; altText?: string | null }
      | null
      | undefined;
    const galleryItems = Array.isArray(s.galleryItems)
      ? (s.galleryItems as Array<{
          altText?: string | null;
          caption?: string | null;
          sortOrder?: number;
          media?: { publicUrl?: string; altText?: string | null; fileName?: string };
        }>)
      : [];
    const highlights = Array.isArray(s.highlights)
      ? (s.highlights as Array<{ text: string; sortOrder?: number }>)
      : [];
    const sectorDetail = s.sectorDetail as
      | {
          eyebrow?: string | null;
          heading?: string | null;
          description?: string | null;
          verificationNote?: string | null;
          infoCards?: Array<{
            label: string;
            value: string;
            detail?: string | null;
            sortOrder?: number;
          }>;
          keyHighlights?: Array<{ text: string; sortOrder?: number }>;
        }
      | null
      | undefined;
    const videos = Array.isArray(s.videos)
      ? (s.videos as Array<{
          sourceType: string;
          title?: string | null;
          videoUrl: string;
          youtubeVideoId?: string | null;
          autoplay?: boolean;
          muted?: boolean;
          loop?: boolean;
          startSeconds?: number;
          durationSeconds?: number | null;
          showControls?: boolean;
          sortOrder?: number;
        }>)
      : [];
    const documents = Array.isArray(s.documents)
      ? (s.documents as Array<{
          title: string;
          downloadLabel: string;
          documentUrl: string;
          isVisible?: boolean;
          sortOrder?: number;
        }>)
      : [];

    const slug = typeof s.slug === 'string' ? s.slug : '';
    const name = typeof s.name === 'string' ? s.name : '';

    return {
      slug,
      name,
      location: typeof s.location === 'string' ? s.location : '',
      category: typeof s.category === 'string' ? s.category : '',
      lifecycleStatus:
        typeof s.lifecycleStatus === 'string' ? s.lifecycleStatus : '',
      statusLabel: typeof s.statusLabel === 'string' ? s.statusLabel : null,
      shortSummary: typeof s.shortSummary === 'string' ? s.shortSummary : null,
      description: typeof s.description === 'string' ? s.description : '',
      overview: typeof s.overview === 'string' ? s.overview : '',
      completionYear:
        typeof s.completionYear === 'string' ? s.completionYear : null,
      isFeatured: Boolean(s.isFeatured),
      isFlagship: Boolean(s.isFlagship),
      sortOrder: typeof s.sortOrder === 'number' ? s.sortOrder : 0,
      publishedAt: publishedAt.toISOString(),
      coverImage: coverMedia?.publicUrl ?? null,
      coverImageAlt: coverMedia?.altText ?? null,
      gallery: galleryItems
        .filter((g) => Boolean(g.media?.publicUrl))
        .map((g) => ({
          src: g.media!.publicUrl!,
          alt: g.altText || g.media?.altText || g.media?.fileName || name,
          caption: g.caption ?? null,
        })),
      highlights: highlights.map((h) => h.text),
      sectorDetails: sectorDetail
        ? {
            eyebrow: sectorDetail.eyebrow ?? '',
            heading: sectorDetail.heading ?? '',
            description: sectorDetail.description ?? '',
            verificationNote: sectorDetail.verificationNote ?? null,
            infoCards: (sectorDetail.infoCards ?? []).map((c) => ({
              label: c.label,
              value: c.value,
              detail: c.detail ?? null,
            })),
            keyHighlights: (sectorDetail.keyHighlights ?? []).map((k) => ({
              text: k.text,
            })),
          }
        : null,
      videos: videos.map((v) => ({
        sourceType: v.sourceType,
        title: v.title ?? null,
        videoUrl: v.videoUrl,
        youtubeVideoId: v.youtubeVideoId ?? null,
        autoplay: v.autoplay ?? true,
        muted: v.muted ?? true,
        loop: v.loop ?? true,
        startSeconds: v.startSeconds ?? 0,
        durationSeconds: v.durationSeconds ?? 10,
        showControls: v.showControls ?? false,
      })),
      documents: documents
        .filter((d) => d.isVisible !== false)
        .map((d) => ({
          title: d.title,
          downloadLabel: d.downloadLabel,
          documentUrl: d.documentUrl,
        })),
    };
  }

  async getPreview(site: ResolvedSiteContext, projectId: string) {
    this.assertSkdEmpireScope(site);
    const project = await this.findProjectOrThrow(site.id, projectId);
    return {
      previewMode: 'DRAFT' as const,
      site,
      project,
    };
  }

  async getPublishedSnapshot(site: ResolvedSiteContext, projectId: string) {
    this.assertSkdEmpireScope(site);
    const project = await this.findProjectOrThrow(site.id, projectId);

    const revision = await this.prisma.contentRevision.findFirst({
      where: {
        entityType: 'PROJECT',
        entityId: project.id,
        isPublishedSnapshot: true,
      },
      orderBy: { version: 'desc' },
      select: {
        id: true,
        version: true,
        publishStatus: true,
        snapshot: true,
        createdAt: true,
      },
    });

    return {
      site,
      projectId: project.id,
      published: revision ? revision.snapshot : null,
      revision: revision
        ? {
            id: revision.id,
            version: revision.version,
            createdAt: revision.createdAt,
          }
        : null,
    };
  }

  async publishProject(
    site: ResolvedSiteContext,
    actorId: string,
    projectId: string,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.findProjectOrThrow(site.id, projectId);

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const project = await tx.project.update({
        where: { id: existing.id },
        data: {
          publishStatus: 'PUBLISHED',
          publishedAt: now,
        },
        include: PROJECT_DETAIL_INCLUDE,
      });

      await tx.contentRevision.updateMany({
        where: {
          entityType: 'PROJECT',
          entityId: project.id,
          isPublishedSnapshot: true,
        },
        data: { isPublishedSnapshot: false },
      });

      await this.recordRevision(tx, {
        siteId: site.id,
        projectId: project.id,
        actorId,
        publishStatus: 'PUBLISHED',
        isPublishedSnapshot: true,
        snapshot: project,
        changeSummary: 'Published project snapshot',
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'PUBLISH',
          entityType: 'Project',
          entityId: project.id,
          metadata: { slug: project.slug },
        },
      });

      return project;
    });
  }

  async archiveProject(
    site: ResolvedSiteContext,
    actorId: string,
    projectId: string,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.findProjectOrThrow(site.id, projectId);

    return this.prisma.$transaction(async (tx) => {
      await tx.contentRevision.updateMany({
        where: {
          entityType: 'PROJECT',
          entityId: existing.id,
          isPublishedSnapshot: true,
        },
        data: { isPublishedSnapshot: false },
      });

      const project = await tx.project.update({
        where: { id: existing.id },
        data: { publishStatus: 'ARCHIVED' },
        include: PROJECT_DETAIL_INCLUDE,
      });

      await this.recordRevision(tx, {
        siteId: site.id,
        projectId: project.id,
        actorId,
        publishStatus: 'ARCHIVED',
        isPublishedSnapshot: false,
        snapshot: project,
        changeSummary: 'Archived project',
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'ARCHIVE',
          entityType: 'Project',
          entityId: project.id,
          metadata: { slug: project.slug },
        },
      });

      return project;
    });
  }

  private async findProjectOrThrow(siteId: string, projectId: string) {
    const project = await this.prisma.project.findFirst({
      where: {
        id: projectId,
        projectSites: { some: { siteId } },
      },
      include: PROJECT_DETAIL_INCLUDE,
    });

    if (!project) {
      throw new NotFoundException(`Project "${projectId}" not found for this site`);
    }

    return project;
  }

  private async validateMediaAccess(siteId: string, mediaIds: string[]): Promise<void> {
    const uniqueIds = [...new Set(mediaIds)];
    if (uniqueIds.length === 0) return;

    const found = await this.prisma.mediaAsset.findMany({
      where: {
        id: { in: uniqueIds },
        OR: [{ siteId }, { isShared: true }],
      },
      select: { id: true },
    });

    if (found.length !== uniqueIds.length) {
      throw new BadRequestException(
        'One or more mediaAsset IDs do not exist or are not accessible to skd-empire',
      );
    }
  }

  private async recordRevision(
    tx: Prisma.TransactionClient,
    params: {
      siteId: string;
      projectId: string;
      actorId: string;
      publishStatus: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
      isPublishedSnapshot: boolean;
      snapshot: unknown;
      changeSummary: string;
    },
  ): Promise<void> {
    const latest = await tx.contentRevision.findFirst({
      where: {
        entityType: 'PROJECT',
        entityId: params.projectId,
      },
      orderBy: { version: 'desc' },
      select: { version: true },
    });

    const nextVersion = (latest?.version ?? 0) + 1;

    await tx.contentRevision.create({
      data: {
        siteId: params.siteId,
        entityType: 'PROJECT',
        entityId: params.projectId,
        projectId: params.projectId,
        version: nextVersion,
        publishStatus: params.publishStatus,
        snapshot: JSON.parse(JSON.stringify(params.snapshot)) as Prisma.InputJsonValue,
        changeSummary: params.changeSummary,
        isPublishedSnapshot: params.isPublishedSnapshot,
        createdById: params.actorId,
      },
    });
  }
}
