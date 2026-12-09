import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export type SettingsGroupKey =
  | 'company'
  | 'contact'
  | 'social'
  | 'cookies'
  | 'preferences';

export const SETTINGS_GROUPS: readonly SettingsGroupKey[] = [
  'company',
  'contact',
  'social',
  'cookies',
  'preferences',
];

export class CompanySettingsDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  companyName?: string;

  @IsOptional()
  @ValidateIf((o: CompanySettingsDto) => Boolean(o.businessEmail))
  @IsEmail()
  businessEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  salesPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  secondaryPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  registeredAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  officeAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  officeHours?: string;

  @IsOptional()
  @ValidateIf((o: CompanySettingsDto) => Boolean(o.googleMapsUrl))
  @Matches(/^https?:\/\/.+/, { message: 'googleMapsUrl must be an http/https URL' })
  @MaxLength(500)
  googleMapsUrl?: string;
}

export class ContactSettingsDto {
  @IsOptional()
  @ValidateIf((o: ContactSettingsDto) => Boolean(o.defaultSalesEmail))
  @IsEmail()
  defaultSalesEmail?: string;

  @IsOptional()
  @IsArray()
  @IsEmail({}, { each: true })
  enquiryNotificationRecipients?: string[];

  @IsOptional()
  @ValidateIf((o: ContactSettingsDto) => Boolean(o.whatsappNumber))
  @Matches(/^\+?\d{7,15}$/, {
    message: 'whatsappNumber must be 7-15 digits (optional leading +)',
  })
  whatsappNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  defaultEnquirySubject?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  notificationsEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  defaultLeadAssignee?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  autoResponseEnabled?: boolean;
}

export class SocialSettingsDto {
  @IsOptional()
  @ValidateIf((o: SocialSettingsDto) => Boolean(o.facebookUrl))
  @Matches(/^https?:\/\/.+/, { message: 'facebookUrl must be an http/https URL' })
  @MaxLength(500)
  facebookUrl?: string;

  @IsOptional()
  @ValidateIf((o: SocialSettingsDto) => Boolean(o.instagramUrl))
  @Matches(/^https?:\/\/.+/, { message: 'instagramUrl must be an http/https URL' })
  @MaxLength(500)
  instagramUrl?: string;

  @IsOptional()
  @ValidateIf((o: SocialSettingsDto) => Boolean(o.linkedinUrl))
  @Matches(/^https?:\/\/.+/, { message: 'linkedinUrl must be an http/https URL' })
  @MaxLength(500)
  linkedinUrl?: string;

  @IsOptional()
  @ValidateIf((o: SocialSettingsDto) => Boolean(o.youtubeUrl))
  @Matches(/^https?:\/\/.+/, { message: 'youtubeUrl must be an http/https URL' })
  @MaxLength(500)
  youtubeUrl?: string;

  @IsOptional()
  @ValidateIf((o: SocialSettingsDto) => Boolean(o.twitterUrl))
  @Matches(/^https?:\/\/.+/, { message: 'twitterUrl must be an http/https URL' })
  @MaxLength(500)
  twitterUrl?: string;
}

export class CookiesSettingsDto {
  @IsOptional()
  @ValidateIf((o: CookiesSettingsDto) => Boolean(o.gaMeasurementId))
  @Matches(/^G-[A-Z0-9]{4,20}$/, {
    message: 'gaMeasurementId must match G-XXXXXXXXXX format',
  })
  gaMeasurementId?: string;

  @IsOptional()
  @ValidateIf((o: CookiesSettingsDto) => Boolean(o.googleAdsId))
  @Matches(/^AW-[A-Z0-9]{4,20}$/, {
    message: 'googleAdsId must match AW-XXXXXXXXXX format',
  })
  googleAdsId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  googleAdsConversionLabel?: string;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  analyticsEnabled?: boolean;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  marketingEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  cookieConsentText?: string;

  @IsOptional()
  @ValidateIf((o: CookiesSettingsDto) => Boolean(o.cookiePolicyUrl))
  @Matches(/^(\/|https?:\/\/).+/, {
    message: 'cookiePolicyUrl must be a relative path or http/https URL',
  })
  @MaxLength(300)
  cookiePolicyUrl?: string;
}

export class PreferencesSettingsDto {
  @IsOptional()
  @ValidateIf((o: PreferencesSettingsDto) => Boolean(o.defaultContactEmail))
  @IsEmail()
  defaultContactEmail?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  maintenanceNotice?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  announcementText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  defaultBusinessTagline?: string;
}
