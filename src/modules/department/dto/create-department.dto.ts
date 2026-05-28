import {
  IsString,
  Length,
  IsUUID,
  Matches,
  IsOptional,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateDepartmentDto {

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Hospital UUID',
    format: 'uuid',
    required: false,
  })
  @IsOptional()
  @IsUUID('4', { message: 'Hospital ID must be a valid UUID' })
  hospital_id?: string;


  @ApiProperty({
    example: 'Cardiology',
    description: 'Department name (only letters allowed)',
    minLength: 3,
    maxLength: 50,
    required: true,
  })
  @Transform(({ value }) => value.trim())
  @IsString({ message: 'Department name must be a string' })
  @Length(3, 50, {
    message: 'Department name must be between 3 and 50 characters',
  })
  @Matches(/^[A-Za-z\s]+$/, {
    message: 'Department name must contain only letters',
  })
  name!: string;

  @ApiPropertyOptional({
    description: 'Bo‘lim uchun maxsus AI tizim prompti (check-in AI tahlili). Bo‘sh qoldirilsa koddagi default ishlatiladi.',
    maxLength: 20000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(20000, { message: 'AI system prompt is too long' })
  ai_system_prompt?: string | null;
}