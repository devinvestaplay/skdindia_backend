import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';

export class RefreshDto {
  @ApiPropertyOptional({
    description: 'Optional refresh token when not sent via HttpOnly cookie',
  })
  @IsOptional()
  @IsString()
  refreshToken?: string;
}
