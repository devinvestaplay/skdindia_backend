import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class ListMediaQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @IsIn(['IMAGE', 'SVG', 'VIDEO', 'DOCUMENT'])
  mediaType?: 'IMAGE' | 'SVG' | 'VIDEO' | 'DOCUMENT';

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

export class UpdateMediaDto {
  @IsOptional()
  @IsString()
  @MaxLength(255)
  altText?: string | null;
}
