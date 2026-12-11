import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class ListTestimonialsQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(['DRAFT', 'PUBLISHED', 'ARCHIVED'])
  status?: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

  @IsOptional()
  @IsIn(['TEXT', 'IMAGE', 'VIDEO'])
  type?: 'TEXT' | 'IMAGE' | 'VIDEO';

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  pageSize?: number;
}

export class CreateTestimonialDto {
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  customerName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  designation?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  customerLocation?: string | null;

  @IsOptional()
  @IsUUID()
  projectId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  projectName?: string | null;

  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  quote!: string;

  @IsOptional()
  @IsIn(['TEXT', 'IMAGE', 'VIDEO'])
  testimonialType?: 'TEXT' | 'IMAGE' | 'VIDEO';

  @IsOptional()
  @IsUUID()
  photoMediaId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  videoUrl?: string | null;

  @IsOptional()
  @IsUUID()
  videoThumbnailMediaId?: string | null;

  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  consentGiven?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  consentSource?: string | null;
}

export class UpdateTestimonialDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  customerName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  designation?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  customerLocation?: string | null;

  @IsOptional()
  @IsUUID()
  projectId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  projectName?: string | null;

  @IsOptional()
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  quote?: string;

  @IsOptional()
  @IsIn(['TEXT', 'IMAGE', 'VIDEO'])
  testimonialType?: 'TEXT' | 'IMAGE' | 'VIDEO';

  @IsOptional()
  @IsUUID()
  photoMediaId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  videoUrl?: string | null;

  @IsOptional()
  @IsUUID()
  videoThumbnailMediaId?: string | null;

  @IsOptional()
  @IsBoolean()
  isFeatured?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  consentGiven?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  consentSource?: string | null;
}

export class ReorderTestimonialsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  orderedIds!: string[];
}
