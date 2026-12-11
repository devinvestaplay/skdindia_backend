import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ResolvedSiteContext } from '../auth/auth.types.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { ListMediaQueryDto, UpdateMediaDto } from './dto/media.dto.js';
import {
  validateUploadedMediaFile,
  type UploadedFilePayload,
} from './media-validation.js';

const SKD_EMPIRE_SITE_KEY = 'skd-empire';

export interface MediaUsageReference {
  type:
    | 'PROJECT_COVER'
    | 'PROJECT_GALLERY'
    | 'PROJECT_VIDEO'
    | 'PROJECT_DOCUMENT'
    | 'SEO_OG_IMAGE'
    | 'TESTIMONIAL_PHOTO'
    | 'TESTIMONIAL_VIDEO_THUMBNAIL'
    | 'PAGE_SECTION';
  id: string;
  label: string;
}

@Injectable()
export class MediaService {
  constructor(private readonly prisma: PrismaService) {}

  private assertSkdEmpireScope(site: ResolvedSiteContext) {
    if (site.key !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `Media Library is restricted to "${SKD_EMPIRE_SITE_KEY}" in Phase 9`,
      );
    }
  }

  private resolvePreviewUrl(storageKey: string, publicUrl: string | null): string {
    if (storageKey.startsWith('external/') && publicUrl) {
      return publicUrl;
    }
    return `/api/cms-media/${storageKey.replace(/^\/+/, '')}`;
  }

  private async collectReferences(assetId: string): Promise<MediaUsageReference[]> {
    const asset = await this.prisma.mediaAsset.findUnique({
      where: { id: assetId },
      include: {
        projectCovers: { select: { id: true, name: true, slug: true } },
        projectGalleryItems: {
          select: { id: true, project: { select: { id: true, name: true } } },
        },
        projectVideos: {
          select: { id: true, project: { select: { id: true, name: true } } },
        },
        projectDocuments: {
          select: {
            id: true,
            title: true,
            project: { select: { id: true, name: true } },
          },
        },
        seoOgImages: {
          select: { id: true, entityType: true, pageKey: true, title: true },
        },
        testimonials: { select: { id: true, customerName: true } },
        testimonialVideoThumbnails: { select: { id: true, customerName: true } },
        pageSections: {
          select: { id: true, sectionKey: true, page: { select: { title: true } } },
        },
      },
    });

    if (!asset) return [];

    const refs: MediaUsageReference[] = [];
    for (const p of asset.projectCovers) {
      refs.push({
        type: 'PROJECT_COVER',
        id: p.id,
        label: `Project Cover: ${p.name}`,
      });
    }
    for (const g of asset.projectGalleryItems) {
      refs.push({
        type: 'PROJECT_GALLERY',
        id: g.id,
        label: `Project Gallery: ${g.project.name}`,
      });
    }
    for (const v of asset.projectVideos) {
      refs.push({
        type: 'PROJECT_VIDEO',
        id: v.id,
        label: `Project Video: ${v.project.name}`,
      });
    }
    for (const d of asset.projectDocuments) {
      refs.push({
        type: 'PROJECT_DOCUMENT',
        id: d.id,
        label: `Project Brochure (${d.title}): ${d.project.name}`,
      });
    }
    for (const s of asset.seoOgImages) {
      refs.push({
        type: 'SEO_OG_IMAGE',
        id: s.id,
        label: `SEO Open Graph (${s.pageKey || s.entityType}): ${s.title}`,
      });
    }
    for (const t of asset.testimonials) {
      refs.push({
        type: 'TESTIMONIAL_PHOTO',
        id: t.id,
        label: `Testimonial Photo: ${t.customerName}`,
      });
    }
    for (const t of asset.testimonialVideoThumbnails) {
      refs.push({
        type: 'TESTIMONIAL_VIDEO_THUMBNAIL',
        id: t.id,
        label: `Testimonial Video Thumbnail: ${t.customerName}`,
      });
    }
    for (const ps of asset.pageSections) {
      refs.push({
        type: 'PAGE_SECTION',
        id: ps.id,
        label: `Page Section (${ps.sectionKey}): ${ps.page.title}`,
      });
    }

    return refs;
  }

  async listMedia(site: ResolvedSiteContext, query: ListMediaQueryDto) {
    this.assertSkdEmpireScope(site);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 24;

    const where: Record<string, unknown> = {
      OR: [{ siteId: site.id }, { isShared: true }],
    };
    if (query.mediaType) {
      where.mediaType = query.mediaType;
    }
    if (query.search?.trim()) {
      const term = query.search.trim();
      where.AND = [
        {
          OR: [
            { fileName: { contains: term, mode: 'insensitive' } },
            { altText: { contains: term, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const baseScope = { OR: [{ siteId: site.id }, { isShared: true }] };

    const [total, assets, totalAll, imagesCount, videosCount, docsCount] =
      await Promise.all([
        this.prisma.mediaAsset.count({ where }),
        this.prisma.mediaAsset.findMany({
          where,
          include: {
            projectCovers: { select: { id: true, name: true } },
            projectGalleryItems: {
              select: { id: true, project: { select: { id: true, name: true } } },
            },
            projectVideos: {
              select: { id: true, project: { select: { id: true, name: true } } },
            },
            projectDocuments: {
              select: {
                id: true,
                title: true,
                project: { select: { id: true, name: true } },
              },
            },
            seoOgImages: {
              select: { id: true, entityType: true, pageKey: true, title: true },
            },
            testimonials: { select: { id: true, customerName: true } },
            testimonialVideoThumbnails: { select: { id: true, customerName: true } },
            pageSections: {
              select: { id: true, sectionKey: true, page: { select: { title: true } } },
            },
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        this.prisma.mediaAsset.count({ where: baseScope }),
        this.prisma.mediaAsset.count({
          where: { ...baseScope, mediaType: { in: ['IMAGE', 'SVG'] } },
        }),
        this.prisma.mediaAsset.count({
          where: { ...baseScope, mediaType: 'VIDEO' },
        }),
        this.prisma.mediaAsset.count({
          where: { ...baseScope, mediaType: 'DOCUMENT' },
        }),
      ]);

    const items = assets.map((asset) => {
      const references: MediaUsageReference[] = [
        ...asset.projectCovers.map((p) => ({
          type: 'PROJECT_COVER' as const,
          id: p.id,
          label: `Project Cover: ${p.name}`,
        })),
        ...asset.projectGalleryItems.map((g) => ({
          type: 'PROJECT_GALLERY' as const,
          id: g.id,
          label: `Project Gallery: ${g.project.name}`,
        })),
        ...asset.projectVideos.map((v) => ({
          type: 'PROJECT_VIDEO' as const,
          id: v.id,
          label: `Project Video: ${v.project.name}`,
        })),
        ...asset.projectDocuments.map((d) => ({
          type: 'PROJECT_DOCUMENT' as const,
          id: d.id,
          label: `Project Brochure (${d.title}): ${d.project.name}`,
        })),
        ...asset.seoOgImages.map((s) => ({
          type: 'SEO_OG_IMAGE' as const,
          id: s.id,
          label: `SEO OG (${s.pageKey || s.entityType}): ${s.title}`,
        })),
        ...asset.testimonials.map((t) => ({
          type: 'TESTIMONIAL_PHOTO' as const,
          id: t.id,
          label: `Testimonial Photo: ${t.customerName}`,
        })),
        ...asset.testimonialVideoThumbnails.map((t) => ({
          type: 'TESTIMONIAL_VIDEO_THUMBNAIL' as const,
          id: t.id,
          label: `Testimonial Thumbnail: ${t.customerName}`,
        })),
        ...asset.pageSections.map((ps) => ({
          type: 'PAGE_SECTION' as const,
          id: ps.id,
          label: `Page Section (${ps.sectionKey}): ${ps.page.title}`,
        })),
      ];

      return {
        id: asset.id,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        mediaType: asset.mediaType,
        sizeBytes: asset.sizeBytes,
        storageKey: asset.storageKey,
        publicUrl: asset.publicUrl,
        previewUrl: this.resolvePreviewUrl(asset.storageKey, asset.publicUrl),
        altText: asset.altText,
        isShared: asset.isShared,
        createdAt: asset.createdAt.toISOString(),
        usageCount: references.length,
        references,
        canDelete: references.length === 0,
      };
    });

    return {
      summary: {
        total: totalAll,
        images: imagesCount,
        videos: videosCount,
        documents: docsCount,
        inUse: items.filter((i) => i.usageCount > 0).length,
      },
      items,
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    };
  }

  async getMediaUsage(site: ResolvedSiteContext, id: string) {
    this.assertSkdEmpireScope(site);
    const asset = await this.prisma.mediaAsset.findFirst({
      where: { id, OR: [{ siteId: site.id }, { isShared: true }] },
      select: { id: true, fileName: true },
    });
    if (!asset) {
      throw new NotFoundException(`Media asset "${id}" not found`);
    }
    const references = await this.collectReferences(asset.id);
    return {
      id: asset.id,
      fileName: asset.fileName,
      usageCount: references.length,
      canDelete: references.length === 0,
      references,
    };
  }

  async uploadMedia(
    site: ResolvedSiteContext,
    actorId: string,
    file: UploadedFilePayload | undefined,
  ) {
    this.assertSkdEmpireScope(site);
    const mediaType = validateUploadedMediaFile(file);
    const validatedFile = file!;

    const safeExt = extname(validatedFile.originalname).replace(/[^a-zA-Z0-9.]/g, '');
    const storedFileName = `${randomUUID()}${safeExt}`;
    const storageKey = `${SKD_EMPIRE_SITE_KEY}/${storedFileName}`;
    const targetDir = join(process.cwd(), 'uploads', SKD_EMPIRE_SITE_KEY);
    await mkdir(targetDir, { recursive: true });
    await writeFile(join(targetDir, storedFileName), validatedFile.buffer);

    const publicUrl = `/uploads/${storageKey}`;
    const asset = await this.prisma.mediaAsset.create({
      data: {
        siteId: site.id,
        isShared: false,
        fileName: validatedFile.originalname.slice(0, 255),
        mimeType: validatedFile.mimetype,
        mediaType,
        sizeBytes: validatedFile.size,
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

    return {
      ...asset,
      previewUrl: this.resolvePreviewUrl(asset.storageKey, asset.publicUrl),
      usageCount: 0,
      references: [],
      canDelete: true,
    };
  }

  async updateMedia(
    site: ResolvedSiteContext,
    actorId: string,
    id: string,
    dto: UpdateMediaDto,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.prisma.mediaAsset.findFirst({
      where: { id, OR: [{ siteId: site.id }, { isShared: true }] },
    });
    if (!existing) {
      throw new NotFoundException(`Media asset "${id}" not found`);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.mediaAsset.update({
        where: { id: existing.id },
        data: {
          altText:
            dto.altText !== undefined
              ? dto.altText?.trim() || null
              : existing.altText,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'MediaAsset',
          entityId: updated.id,
          metadata: { fileName: updated.fileName },
        },
      });

      return updated;
    });
  }

  async deleteMedia(site: ResolvedSiteContext, actorId: string, id: string) {
    this.assertSkdEmpireScope(site);
    const existing = await this.prisma.mediaAsset.findFirst({
      where: { id, siteId: site.id },
    });
    if (!existing) {
      throw new NotFoundException(`Media asset "${id}" not found for this site`);
    }

    const references = await this.collectReferences(existing.id);
    if (references.length > 0) {
      throw new ConflictException({
        message: `Cannot delete "${existing.fileName}" because it is referenced by ${references.length} CMS record(s).`,
        references,
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.mediaAsset.delete({ where: { id: existing.id } });
      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'DELETE',
          entityType: 'MediaAsset',
          entityId: existing.id,
          metadata: { fileName: existing.fileName, storageKey: existing.storageKey },
        },
      });
    });

    // Remove local file on disk safely (never traverse outside uploads/)
    if (!existing.storageKey.startsWith('external/')) {
      const uploadsRoot = resolve(process.cwd(), 'uploads');
      const targetPath = resolve(uploadsRoot, existing.storageKey);
      if (targetPath.startsWith(`${uploadsRoot}/`)) {
        await unlink(targetPath).catch(() => undefined);
      }
    }

    return { deleted: true, id: existing.id };
  }
}
