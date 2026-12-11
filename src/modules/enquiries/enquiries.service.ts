import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ResolvedSiteContext } from '../auth/auth.types.js';
import { SKD_EMPIRE_SITE_KEY } from '../projects/projects.service.js';
import type {
  AddEnquiryNoteDto,
  CreatePublicEnquiryDto,
  ListEnquiriesQueryDto,
  UpdateEnquiryDto,
} from './dto/enquiries.dto.js';
import {
  getIstCalendarContext,
  normalizePhoneToE164,
} from './enquiry-utils.js';

function sanitizeCsvCell(value: string | number | boolean | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

@Injectable()
export class EnquiriesService {
  private readonly logger = new Logger(EnquiriesService.name);

  constructor(private readonly prisma: PrismaService) {}

  private assertSkdEmpireScope(site: ResolvedSiteContext): void {
    if (site.key !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `Enquiries management is scoped exclusively to "${SKD_EMPIRE_SITE_KEY}"`,
      );
    }
  }

  async createPublicEnquiry(siteKey: string, dto: CreatePublicEnquiryDto) {
    if (siteKey !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `Public enquiries API is scoped exclusively to "${SKD_EMPIRE_SITE_KEY}"`,
      );
    }

    if (dto.website && dto.website.trim().length > 0) {
      throw new BadRequestException('Invalid enquiry submission');
    }

    if (!dto.consent) {
      throw new BadRequestException(
        'Consent must be accepted before submitting an enquiry',
      );
    }

    const site = await this.prisma.site.findUnique({
      where: { key: SKD_EMPIRE_SITE_KEY },
      select: { id: true, isActive: true },
    });
    if (!site || !site.isActive) {
      throw new NotFoundException('Active site not found');
    }

    // Idempotency key deduplication
    const idempotencyKey = dto.idempotencyKey?.trim() || null;
    if (idempotencyKey) {
      const existingByKey = await this.prisma.enquiry.findUnique({
        where: { idempotencyKey },
        select: { id: true, status: true, createdAt: true },
      });
      if (existingByKey) {
        return {
          id: existingByKey.id,
          status: existingByKey.status,
          createdAt: existingByKey.createdAt,
          duplicate: true,
        };
      }
    }

    // Resolve matching SKD Empire project by slug or name (never trust client projectId)
    let matchedProject: { id: string; slug: string; name: string } | null = null;
    if (dto.projectSlug) {
      matchedProject = await this.prisma.project.findFirst({
        where: {
          slug: dto.projectSlug,
          projectSites: { some: { siteId: site.id } },
        },
        select: { id: true, slug: true, name: true },
      });
    }
    if (!matchedProject && dto.project) {
      matchedProject = await this.prisma.project.findFirst({
        where: {
          name: { equals: dto.project, mode: 'insensitive' },
          projectSites: { some: { siteId: site.id } },
        },
        select: { id: true, slug: true, name: true },
      });
    }

    const trimmedProject = dto.project?.trim() || null;
    const trimmedProjectSlug = dto.projectSlug?.trim() || null;
    const isGeneralEnquiryProject =
      !trimmedProjectSlug &&
      (!trimmedProject || trimmedProject.toLowerCase() === 'general enquiry');

    let projectKey: string | null = null;
    if (matchedProject) {
      projectKey = `project:${matchedProject.id}`;
    } else if (!isGeneralEnquiryProject) {
      const rawProjectRef = (trimmedProjectSlug || trimmedProject || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      if (rawProjectRef) {
        projectKey = `snapshot:${rawProjectRef.slice(0, 180)}`;
      }
    }

    const source = dto.source ?? (projectKey ? 'PROJECT_ENQUIRY' : 'GENERAL_ENQUIRY');
    const projectNameSnapshot =
      matchedProject?.name ?? trimmedProject ?? null;
    const projectSlugSnapshot =
      matchedProject?.slug ?? trimmedProjectSlug ?? null;
    const normalizedPhone = normalizePhoneToE164(dto.mobile);
    const { businessDate, eligibleAgainAt } = getIstCalendarContext();

    if (projectKey) {
      const existingLock = await this.prisma.projectEnquiryDailyLock.findUnique({
        where: {
          siteId_projectKey_normalizedPhone_businessDate: {
            siteId: site.id,
            projectKey,
            normalizedPhone,
            businessDate,
          },
        },
        select: { id: true },
      });
      if (existingLock) {
        throw new ConflictException({
          code: 'PROJECT_ENQUIRY_ALREADY_SUBMITTED',
          message: 'You have already submitted an enquiry for this project today.',
          eligibleAgainAt,
        });
      }
    } else {
      // 60-second duplicate window protection for general enquiries without a project
      const sixtySecondsAgo = new Date(Date.now() - 60_000);
      const recentDuplicate = await this.prisma.enquiry.findFirst({
        where: {
          siteId: site.id,
          email: dto.email,
          source,
          projectNameSnapshot,
          createdAt: { gte: sixtySecondsAgo },
        },
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, createdAt: true },
      });

      if (recentDuplicate) {
        return {
          id: recentDuplicate.id,
          status: recentDuplicate.status,
          createdAt: recentDuplicate.createdAt,
          duplicate: true,
        };
      }
    }

    // Read Phase 7A contact settings for optional default lead assignment & notification flag
    let defaultAssigneeId: string | null = null;
    let notificationsEnabled = false;
    try {
      const contactSetting = await this.prisma.siteSetting.findUnique({
        where: { siteId_key: { siteId: site.id, key: 'settings.contact' } },
        select: { jsonValue: true },
      });
      const cfg = contactSetting?.jsonValue as
        | { defaultLeadAssignee?: string; notificationsEnabled?: boolean }
        | null
        | undefined;
      notificationsEnabled = Boolean(cfg?.notificationsEnabled);
      const assigneeQuery = cfg?.defaultLeadAssignee?.trim();
      if (assigneeQuery) {
        const assignee = await this.prisma.adminUser.findFirst({
          where: {
            isActive: true,
            OR: [
              { email: { equals: assigneeQuery, mode: 'insensitive' } },
              { fullName: { equals: assigneeQuery, mode: 'insensitive' } },
            ],
          },
          select: { id: true },
        });
        defaultAssigneeId = assignee?.id ?? null;
      }
    } catch {
      // Settings lookup must never block enquiry persistence
    }

    let created: { id: string; status: string; createdAt: Date };
    try {
      created = await this.prisma.$transaction(async (tx) => {
        const enquiry = await tx.enquiry.create({
          data: {
            siteId: site.id,
            projectId: matchedProject?.id ?? null,
            projectNameSnapshot,
            projectSlugSnapshot,
            brochureTitleSnapshot: dto.brochureTitle ?? null,
            fullName: dto.fullName,
            email: dto.email,
            mobile: normalizedPhone,
            message: dto.message ?? null,
            consentAccepted: true,
            source,
            status: 'NEW',
            assignedToId: defaultAssigneeId,
            idempotencyKey,
          },
          select: {
            id: true,
            status: true,
            createdAt: true,
          },
        });

        if (projectKey) {
          await tx.projectEnquiryDailyLock.create({
            data: {
              siteId: site.id,
              projectId: matchedProject?.id ?? null,
              projectKey,
              normalizedPhone,
              businessDate,
              enquiryId: enquiry.id,
            },
          });
        }

        await tx.enquiryStatusHistory.create({
          data: {
            enquiryId: enquiry.id,
            fromStatus: null,
            toStatus: 'NEW',
            reason: `Submitted via ${source}`,
          },
        });

        return enquiry;
      });
    } catch (err: unknown) {
      if (
        typeof err === 'object' &&
        err !== null &&
        'code' in err &&
        (err as { code?: string }).code === 'P2002' &&
        projectKey
      ) {
        throw new ConflictException({
          code: 'PROJECT_ENQUIRY_ALREADY_SUBMITTED',
          message: 'You have already submitted an enquiry for this project today.',
          eligibleAgainAt,
        });
      }
      throw err;
    }

    if (notificationsEnabled) {
      // Outbound mail transport is not configured yet; log safely without PII.
      this.logger.log(
        `Enquiry ${created.id} persisted; notification deferred (no SMTP transport configured).`,
      );
    }

    return {
      id: created.id,
      status: created.status,
      createdAt: created.createdAt,
      duplicate: false,
    };
  }

  async getSummary(site: ResolvedSiteContext) {
    this.assertSkdEmpireScope(site);
    const now = new Date();

    const [
      totalEnquiries,
      newEnquiries,
      contactedLeads,
      followUpsDue,
      convertedLeads,
      brochureRequests,
    ] = await Promise.all([
      this.prisma.enquiry.count({ where: { siteId: site.id } }),
      this.prisma.enquiry.count({ where: { siteId: site.id, status: 'NEW' } }),
      this.prisma.enquiry.count({ where: { siteId: site.id, status: 'CONTACTED' } }),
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
      this.prisma.enquiry.count({ where: { siteId: site.id, status: 'CONVERTED' } }),
      this.prisma.enquiry.count({
        where: { siteId: site.id, source: 'BROCHURE_DOWNLOAD' },
      }),
    ]);

    return {
      site,
      summary: {
        totalEnquiries,
        newEnquiries,
        contactedLeads,
        followUpsDue,
        convertedLeads,
        brochureRequests,
      },
    };
  }

  private buildWhere(siteId: string, query: ListEnquiriesQueryDto): Prisma.EnquiryWhereInput {
    const search = query.search?.trim();
    return {
      siteId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.source ? { source: query.source } : {}),
      ...(query.projectSlug ? { projectSlugSnapshot: query.projectSlug } : {}),
      ...(query.fromDate || query.toDate
        ? {
            createdAt: {
              ...(query.fromDate ? { gte: new Date(query.fromDate) } : {}),
              ...(query.toDate ? { lte: new Date(query.toDate) } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { email: { contains: search, mode: 'insensitive' } },
              { mobile: { contains: search, mode: 'insensitive' } },
              { projectNameSnapshot: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
  }

  async listEnquiries(site: ResolvedSiteContext, query: ListEnquiriesQueryDto) {
    this.assertSkdEmpireScope(site);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;
    const where = this.buildWhere(site.id, query);
    const orderBy: Prisma.EnquiryOrderByWithRelationInput = {
      createdAt: query.sort === 'oldest' ? 'asc' : 'desc',
    };

    const [items, total] = await Promise.all([
      this.prisma.enquiry.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        select: {
          id: true,
          fullName: true,
          email: true,
          mobile: true,
          projectNameSnapshot: true,
          projectSlugSnapshot: true,
          brochureTitleSnapshot: true,
          source: true,
          status: true,
          followUpAt: true,
          anonymizedAt: true,
          createdAt: true,
          updatedAt: true,
          assignedTo: {
            select: { id: true, fullName: true, email: true },
          },
          _count: {
            select: { notes: true },
          },
        },
      }),
      this.prisma.enquiry.count({ where }),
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

  async getEnquiryDetail(site: ResolvedSiteContext, id: string) {
    this.assertSkdEmpireScope(site);
    const enquiry = await this.prisma.enquiry.findFirst({
      where: { id, siteId: site.id },
      include: {
        project: {
          select: { id: true, slug: true, name: true },
        },
        assignedTo: {
          select: { id: true, fullName: true, email: true },
        },
        notes: {
          orderBy: { createdAt: 'desc' },
          include: {
            author: { select: { id: true, fullName: true, email: true } },
          },
        },
        statusHistory: {
          orderBy: { createdAt: 'desc' },
          include: {
            changedBy: { select: { id: true, fullName: true, email: true } },
          },
        },
      },
    });

    if (!enquiry) {
      throw new NotFoundException(`Enquiry "${id}" not found for this site`);
    }

    return enquiry;
  }

  async updateEnquiry(
    site: ResolvedSiteContext,
    actorId: string,
    id: string,
    dto: UpdateEnquiryDto,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.prisma.enquiry.findFirst({
      where: { id, siteId: site.id },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new NotFoundException(`Enquiry "${id}" not found for this site`);
    }

    if (dto.assignedToId) {
      const assignee = await this.prisma.adminUser.findFirst({
        where: { id: dto.assignedToId, isActive: true },
        select: { id: true },
      });
      if (!assignee) {
        throw new BadRequestException('Assigned admin user not found or inactive');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.enquiry.update({
        where: { id: existing.id },
        data: {
          ...(dto.status !== undefined ? { status: dto.status } : {}),
          ...(dto.assignedToId !== undefined ? { assignedToId: dto.assignedToId } : {}),
          ...(dto.followUpAt !== undefined
            ? { followUpAt: dto.followUpAt ? new Date(dto.followUpAt) : null }
            : {}),
        },
      });

      if (dto.status && dto.status !== existing.status) {
        await tx.enquiryStatusHistory.create({
          data: {
            enquiryId: existing.id,
            fromStatus: existing.status,
            toStatus: dto.status,
            changedById: actorId,
            reason: dto.statusReason?.trim() || null,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: dto.status && dto.status !== existing.status ? 'STATUS_CHANGE' : 'UPDATE',
          entityType: 'Enquiry',
          entityId: existing.id,
          metadata: {
            fromStatus: existing.status,
            toStatus: dto.status ?? existing.status,
          },
        },
      });

      return updated;
    });
  }

  async addNote(
    site: ResolvedSiteContext,
    actorId: string,
    id: string,
    dto: AddEnquiryNoteDto,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.prisma.enquiry.findFirst({
      where: { id, siteId: site.id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`Enquiry "${id}" not found for this site`);
    }

    return this.prisma.$transaction(async (tx) => {
      const note = await tx.enquiryNote.create({
        data: {
          enquiryId: existing.id,
          authorId: actorId,
          note: dto.note,
          isInternal: true,
        },
        include: {
          author: { select: { id: true, fullName: true, email: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'CREATE',
          entityType: 'EnquiryNote',
          entityId: note.id,
          metadata: { enquiryId: existing.id },
        },
      });

      return note;
    });
  }

  async anonymizeEnquiry(
    site: ResolvedSiteContext,
    actorId: string,
    id: string,
  ) {
    this.assertSkdEmpireScope(site);
    const existing = await this.prisma.enquiry.findFirst({
      where: { id, siteId: site.id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`Enquiry "${id}" not found for this site`);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.enquiry.update({
        where: { id: existing.id },
        data: {
          fullName: 'Anonymized Lead',
          email: `anonymized-${existing.id.slice(0, 8)}@redacted.invalid`,
          mobile: '0000000000',
          message: null,
          anonymizedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId,
          siteId: site.id,
          action: 'UPDATE',
          entityType: 'Enquiry',
          entityId: existing.id,
          metadata: { action: 'anonymized' },
        },
      });

      return updated;
    });
  }

  async exportCsv(site: ResolvedSiteContext, query: ListEnquiriesQueryDto): Promise<string> {
    this.assertSkdEmpireScope(site);
    const where = this.buildWhere(site.id, query);
    const rows = await this.prisma.enquiry.findMany({
      where,
      orderBy: { createdAt: query.sort === 'oldest' ? 'asc' : 'desc' },
      take: 5000,
      select: {
        id: true,
        fullName: true,
        email: true,
        mobile: true,
        projectNameSnapshot: true,
        projectSlugSnapshot: true,
        brochureTitleSnapshot: true,
        source: true,
        status: true,
        followUpAt: true,
        createdAt: true,
        assignedTo: { select: { fullName: true } },
      },
    });

    const header = [
      'ID',
      'Customer Name',
      'Email',
      'Phone',
      'Interested Project',
      'Project Slug',
      'Brochure Requested',
      'Source',
      'Status',
      'Assigned User',
      'Follow Up At',
      'Submitted At',
    ].join(',');

    const lines = rows.map((r) =>
      [
        r.id,
        r.fullName,
        r.email,
        r.mobile,
        r.projectNameSnapshot ?? '',
        r.projectSlugSnapshot ?? '',
        r.brochureTitleSnapshot ?? '',
        r.source,
        r.status,
        r.assignedTo?.fullName ?? '',
        r.followUpAt ? r.followUpAt.toISOString() : '',
        r.createdAt.toISOString(),
      ]
        .map(sanitizeCsvCell)
        .join(','),
    );

    return [header, ...lines].join('\r\n');
  }
}
