import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, Matches } from 'class-validator';

export class UpdatePrepPlanInventorySettingDto {
  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  enabled?: boolean;

  @ApiPropertyOptional({ example: '08:00', description: 'Daily check time (24h HH:mm)' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, {
    message: 'checkTime must be in 24h HH:mm format (e.g. 08:00)',
  })
  @IsOptional()
  checkTime?: string;
}
