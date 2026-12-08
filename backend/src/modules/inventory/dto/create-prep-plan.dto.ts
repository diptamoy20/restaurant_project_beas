import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PrepPlanStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from 'class-validator';

export class PrepPlanItemDto {
  @ApiProperty({ example: 1, description: 'MenuItem ID' })
  @IsInt()
  menuItemId!: number;

  @ApiPropertyOptional({ example: 10, description: 'Planned quantity to prepare' })
  @IsInt()
  @Min(1)
  @IsOptional()
  plannedQuantity?: number;
}

export class CreatePrepPlanDto {
  @ApiProperty({ example: 'Weekly Lunch Menu', description: 'Name of the prep plan' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional({ example: 'Guest lunch special', description: 'Optional notes' })
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiProperty({ example: '2026-09-10', description: 'ISO date string (inclusive)' })
  @IsDateString()
  startDate!: string;

  @ApiPropertyOptional({ example: '2026-09-16', description: 'ISO date string (inclusive)' })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ example: true, description: 'Repeat the same menu every day' })
  @IsBoolean()
  @IsOptional()
  repeatDaily?: boolean;

  @ApiPropertyOptional({ enum: PrepPlanStatus, default: PrepPlanStatus.DRAFT })
  @IsOptional()
  status?: PrepPlanStatus;

  @ApiProperty({ type: [PrepPlanItemDto], description: 'Menu items planned for preparation' })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PrepPlanItemDto)
  items!: PrepPlanItemDto[];
}

export class UpdatePrepPlanDto {
  @ApiPropertyOptional({ example: 'Weekly Lunch Menu' })
  @IsString()
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional({ example: '2026-09-10' })
  @IsDateString()
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ example: '2026-09-16' })
  @IsDateString()
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ example: true })
  @IsBoolean()
  @IsOptional()
  repeatDaily?: boolean;

  @ApiPropertyOptional({ enum: PrepPlanStatus })
  @IsOptional()
  status?: PrepPlanStatus;

  @ApiPropertyOptional({ type: [PrepPlanItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PrepPlanItemDto)
  @IsOptional()
  items?: PrepPlanItemDto[];
}
