import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class CreateNewsArticleDto {
  @ApiProperty({ example: 'Yangi tadqiqot natijalari' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @ApiProperty({ example: 'Qisqa mazmun' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(2000)
  summary: string;

  @ApiProperty({ example: 'To‘liq matn...' })
  @IsString()
  @IsNotEmpty()
  content: string;

  @ApiProperty({ example: 'Yangi tadqiqot' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  category: string;

  @ApiProperty({ example: 'Kardiologiya' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  specialty: string;

  @ApiPropertyOptional({ description: 'Bo‘lim UUID; bo‘sh bo‘lsa — barcha bo‘limlar (umumiy)' })
  @IsOptional()
  @IsUUID('4')
  department_id?: string | null;

  @ApiPropertyOptional({ description: 'Faqat https URL (yuklash alohida endpoint orqali)' })
  @IsOptional()
  @IsString()
  @ValidateIf((o) => typeof o.image_url === 'string' && o.image_url.trim().length > 0)
  @Matches(/^https:\/\/.+/i, { message: 'image_url faqat https manzil bo‘lishi kerak' })
  @MaxLength(2000)
  image_url?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  source?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  is_new?: boolean;

  @ApiPropertyOptional({ default: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  read_minutes?: number;
}

export class UpdateNewsArticleDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  summary?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  content?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  category?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(120)
  specialty?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID('4')
  department_id?: string | null;

  @ApiPropertyOptional({ description: 'Faqat https URL' })
  @IsOptional()
  @IsString()
  @ValidateIf((o) => typeof o.image_url === 'string' && o.image_url.trim().length > 0)
  @Matches(/^https:\/\/.+/i, { message: 'image_url faqat https manzil bo‘lishi kerak' })
  @MaxLength(2000)
  image_url?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  source?: string;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_new?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  read_minutes?: number;

  @ApiPropertyOptional({ description: 'ISO date string' })
  @IsOptional()
  @IsString()
  published_at?: string;
}
