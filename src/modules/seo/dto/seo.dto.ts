import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class UpdateGlobalSeoDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  siteName?: string;

  @IsString()
  @MaxLength(255)
  title!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  canonicalUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  ogTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  ogDescription?: string;

  @IsOptional()
  @IsUUID()
  ogImageMediaId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  ogImageUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  twitterTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  twitterDescription?: string;

  @IsOptional()
  @IsIn(['summary', 'summary_large_image'])
  twitterCard?: 'summary' | 'summary_large_image';

  @IsOptional()
  @IsBoolean()
  noIndex?: boolean;

  @IsOptional()
  @IsBoolean()
  noFollow?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  keywords?: string[];
}

export class UpdateEntitySeoDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  canonicalUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  ogTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  ogDescription?: string;

  @IsOptional()
  @IsUUID()
  ogImageMediaId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  ogImageUrl?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  twitterTitle?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  twitterDescription?: string;

  @IsOptional()
  @IsIn(['summary', 'summary_large_image'])
  twitterCard?: 'summary' | 'summary_large_image';

  @IsOptional()
  @IsBoolean()
  noIndex?: boolean;

  @IsOptional()
  @IsBoolean()
  noFollow?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  keywords?: string[];
}
