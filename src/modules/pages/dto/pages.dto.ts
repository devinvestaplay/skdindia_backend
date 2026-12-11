import {
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class UpdatePageSectionDto {
  @IsOptional()
  @IsString()
  @MaxLength(240)
  title?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  subtitle?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  body?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  ctaLabel?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  ctaHref?: string | null;

  @IsOptional()
  @IsUUID()
  mediaId?: string | null;

  @IsOptional()
  @IsObject()
  content?: Record<string, unknown> | null;

  @IsOptional()
  @IsBoolean()
  isVisible?: boolean;
}

export class PublishPageDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeSummary?: string;
}

export class RestorePageRevisionDto {
  @IsUUID()
  revisionId!: string;
}
