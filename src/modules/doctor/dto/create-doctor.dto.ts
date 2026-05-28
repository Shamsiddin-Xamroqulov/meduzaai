import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateDoctorDto {
  @ApiPropertyOptional({
    example: 'Ali Valiyev',
    description: 'Doctor full name',
  })
  @IsOptional()
  @Transform(({ value }) => value?.trim())
  @IsString({ message: 'Full name must be a string' })
  @Length(3, 100, {
    message: 'Full name must be between 3 and 100 characters',
  })
  full_name?: string;

  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'User UUID',
    format: 'uuid',
  })
  @IsUUID('4', { message: 'User id must be a valid UUID' })
  @IsNotEmpty({ message: 'User id is required!' })
  user_id!: string;

  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Hospital UUID',
    format: 'uuid',
  })
  @IsUUID('4', { message: 'Hospital id must be a valid UUID' })
  @IsNotEmpty({ message: 'Hospital id is required!' })
  hospital_id!: string;

  @ApiProperty({
    example: '660e8400-e29b-41d4-a716-446655440111',
    description: 'Department UUID',
    format: 'uuid',
  })
  @IsUUID('4', { message: 'Department id must be a valid UUID' })
  @IsNotEmpty({ message: 'Department id is required!' })
  department_id!: string;

  @ApiProperty({
    example: 'Cardiologist',
    description: 'Doctor specialization',
    minLength: 3,
    maxLength: 100,
  })
  @Transform(({ value }) => value?.trim())
  @IsNotEmpty({ message: 'Specialization is required!' })
  @IsString({ message: 'Specialization must be a string!' })
  @Length(3, 100, {
    message: 'Specialization must be between 3 and 100 characters',
  })
  specialization!: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Doctor active status',
    default: true,
  })
  @IsOptional()
  @IsBoolean({ message: 'Is active must be a boolean' })
  is_active?: boolean;

  @ApiPropertyOptional({
    example: 'refresh_token_example',
    description: 'Doctor refresh token',
  })
  @IsOptional()
  @IsString({ message: 'Refresh token must be a string' })
  refresh_token?: string;

  @ApiPropertyOptional({
    example: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...',
    description: 'Doctor avatar URL or base64 string',
  })
  @IsOptional()
  @IsString({ message: 'Avatar url must be a string' })
  avatar_url?: string;
}