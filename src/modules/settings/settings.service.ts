import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { ResolvedSiteContext } from '../auth/auth.types.js';
import { SKD_EMPIRE_SITE_KEY } from '../projects/projects.service.js';
import {
  CompanySettingsDto,
  ContactSettingsDto,
  CookiesSettingsDto,
  PreferencesSettingsDto,
  SETTINGS_GROUPS,
  SocialSettingsDto,
  type SettingsGroupKey,
} from './dto/settings.dto.js';

export interface SiteSettingsBundle {
  company: Required<CompanySettingsDto>;
  contact: Required<ContactSettingsDto>;
  social: Required<SocialSettingsDto>;
  cookies: Required<CookiesSettingsDto>;
  preferences: Required<PreferencesSettingsDto>;
}

const DEFAULT_SETTINGS: SiteSettingsBundle = {
  company: {
    companyName: 'SKD Empire',
    businessEmail: '',
    salesPhone: '',
    secondaryPhone: '',
    registeredAddress: '',
    officeAddress: '',
    officeHours: '',
    googleMapsUrl: '',
  },
  contact: {
    defaultSalesEmail: '',
    enquiryNotificationRecipients: [],
    whatsappNumber: '',
    defaultEnquirySubject: 'Project Enquiry — SKD Empire',
    notificationsEnabled: false,
    defaultLeadAssignee: '',
    autoResponseEnabled: false,
  },
  social: {
    facebookUrl: '',
    instagramUrl: '',
    linkedinUrl: '',
    youtubeUrl: '',
    twitterUrl: '',
  },
  cookies: {
    gaMeasurementId: '',
    googleAdsId: '',
    googleAdsConversionLabel: '',
    analyticsEnabled: false,
    marketingEnabled: false,
    cookieConsentText:
      'We use essential cookies to keep this site reliable and optional analytics cookies, with your consent, to understand how visitors engage with our developments.',
    cookiePolicyUrl: '/cookie-policy',
  },
  preferences: {
    defaultContactEmail: '',
    maintenanceNotice: '',
    announcementText: '',
    defaultBusinessTagline:
      'Creating remarkable spaces and meaningful developments for generations to come.',
  },
};

const GROUP_DTO_MAP = {
  company: CompanySettingsDto,
  contact: ContactSettingsDto,
  social: SocialSettingsDto,
  cookies: CookiesSettingsDto,
  preferences: PreferencesSettingsDto,
} as const;

@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  private assertSkdEmpireScope(site: ResolvedSiteContext): void {
    if (site.key !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `Settings management is scoped exclusively to "${SKD_EMPIRE_SITE_KEY}"`,
      );
    }
  }

  private assertValidGroup(group: string): asserts group is SettingsGroupKey {
    if (!SETTINGS_GROUPS.includes(group as SettingsGroupKey)) {
      throw new BadRequestException(
        `Invalid settings group "${group}". Allowed: ${SETTINGS_GROUPS.join(', ')}`,
      );
    }
  }

  async getAllAdminSettings(site: ResolvedSiteContext) {
    this.assertSkdEmpireScope(site);
    const bundle = await this.loadBundle(site.id);
    return { site, settings: bundle };
  }

  async getAdminSettingGroup(site: ResolvedSiteContext, group: string) {
    this.assertSkdEmpireScope(site);
    this.assertValidGroup(group);
    const bundle = await this.loadBundle(site.id);
    return { site, group, data: bundle[group] };
  }

  async updateAdminSettingGroup(
    site: ResolvedSiteContext,
    actorId: string,
    group: string,
    rawPayload: Record<string, unknown>,
  ) {
    this.assertSkdEmpireScope(site);
    this.assertValidGroup(group);

    if (!rawPayload || typeof rawPayload !== 'object' || Array.isArray(rawPayload)) {
      throw new BadRequestException('Settings payload must be a JSON object');
    }

    const DtoClass = GROUP_DTO_MAP[group] as new () => object;
    const allowedKeys = Object.keys(DEFAULT_SETTINGS[group]);
    const filteredInput: Record<string, unknown> = {};
    for (const key of Object.keys(rawPayload)) {
      if (!allowedKeys.includes(key)) {
        throw new BadRequestException(`Unknown setting field "${key}" for group "${group}"`);
      }
      filteredInput[key] = rawPayload[key];
    }

    const dtoInstance = plainToInstance(DtoClass, filteredInput);
    const errors = await validate(dtoInstance, {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    if (errors.length > 0) {
      const messages = errors.flatMap((err) =>
        err.constraints ? Object.values(err.constraints) : ['Validation failed'],
      );
      throw new BadRequestException(messages);
    }

    const currentBundle = await this.loadBundle(site.id);
    const mergedGroup = {
      ...currentBundle[group],
      ...filteredInput,
    };

    const settingKey = `settings.${group}`;
    await this.prisma.siteSetting.upsert({
      where: { siteId_key: { siteId: site.id, key: settingKey } },
      update: {
        valueType: 'JSON',
        jsonValue: mergedGroup as unknown as Prisma.InputJsonValue,
      },
      create: {
        siteId: site.id,
        key: settingKey,
        valueType: 'JSON',
        jsonValue: mergedGroup as unknown as Prisma.InputJsonValue,
        description: `SKD Empire ${group} settings`,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorId,
        siteId: site.id,
        action: 'UPDATE',
        entityType: 'SiteSetting',
        metadata: { group, updatedKeys: Object.keys(filteredInput) },
      },
    });

    return { site, group, data: mergedGroup };
  }

  async getPublicSettings(siteKey: string) {
    if (siteKey !== SKD_EMPIRE_SITE_KEY) {
      throw new ForbiddenException(
        `Public settings API is scoped exclusively to "${SKD_EMPIRE_SITE_KEY}"`,
      );
    }

    const site = await this.prisma.site.findUnique({
      where: { key: SKD_EMPIRE_SITE_KEY },
      select: { id: true, isActive: true },
    });
    if (!site || !site.isActive) {
      throw new NotFoundException('Active site not found');
    }

    const bundle = await this.loadBundle(site.id);

    // Strictly sanitized public projection — never expose notification recipients,
    // lead assignment defaults, or internal security settings.
    return {
      site: SKD_EMPIRE_SITE_KEY,
      company: {
        companyName: bundle.company.companyName,
        businessEmail: bundle.company.businessEmail,
        salesPhone: bundle.company.salesPhone,
        secondaryPhone: bundle.company.secondaryPhone,
        registeredAddress: bundle.company.registeredAddress,
        officeAddress: bundle.company.officeAddress,
        officeHours: bundle.company.officeHours,
        googleMapsUrl: bundle.company.googleMapsUrl,
      },
      contact: {
        defaultSalesEmail: bundle.contact.defaultSalesEmail,
        whatsappNumber: bundle.contact.whatsappNumber,
        defaultEnquirySubject: bundle.contact.defaultEnquirySubject,
      },
      social: bundle.social,
      cookies: bundle.cookies,
      preferences: {
        defaultContactEmail: bundle.preferences.defaultContactEmail,
        defaultBusinessTagline: bundle.preferences.defaultBusinessTagline,
      },
    };
  }

  private async loadBundle(siteId: string): Promise<SiteSettingsBundle> {
    const rows = await this.prisma.siteSetting.findMany({
      where: {
        siteId,
        key: { in: SETTINGS_GROUPS.map((g) => `settings.${g}`) },
      },
      select: { key: true, jsonValue: true },
    });

    const bundle: SiteSettingsBundle = {
      company: { ...DEFAULT_SETTINGS.company },
      contact: { ...DEFAULT_SETTINGS.contact },
      social: { ...DEFAULT_SETTINGS.social },
      cookies: { ...DEFAULT_SETTINGS.cookies },
      preferences: { ...DEFAULT_SETTINGS.preferences },
    };

    for (const row of rows) {
      const group = row.key.replace(/^settings\./, '') as SettingsGroupKey;
      if (SETTINGS_GROUPS.includes(group) && row.jsonValue && typeof row.jsonValue === 'object') {
        Object.assign(bundle[group], row.jsonValue as Record<string, unknown>);
      }
    }

    return bundle;
  }
}
