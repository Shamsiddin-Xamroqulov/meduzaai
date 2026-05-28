import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LogsStatus } from '@prisma/client';
import {
  IsString,
  IsNotEmpty,
  IsUUID,
  IsObject,
  IsIn,
  IsOptional,
  IsEnum,
} from 'class-validator';

export class CreateAuditDto {
  @ApiProperty({
    example: 'b1f1c9b2-7c4d-4c8a-9c5e-123456789abc',
    description: 'Actor UUID',
  })
  @IsUUID('4', { message: 'actor_id must be a valid UUID' })
  actor_id: string;

  @ApiProperty({
    example: 'Akbar Toshmatov',
    description: 'Actor full name',
  })
  @IsString({ message: 'actor_name must be a string' })
  @IsNotEmpty({ message: 'actor_name is required' })
  actor_name: string;

  @ApiProperty({
    example: 'Super Admin',
    description: 'Actor role',
  })
  @IsString({ message: 'actor_role must be a string' })
  @IsNotEmpty({ message: 'actor_role is required' })
  actor_role: string;

  @ApiProperty({
    example: 'UPDATE',
    description: 'Action type (CREATE | UPDATE | DELETE)',
  })
  @IsString({ message: 'action must be a string' })
  @IsNotEmpty({ message: 'action is required' })
  action: string;

  @ApiProperty({
    example: 'HOSPITAL',
    description: 'Resource type',
  })
  @IsString({ message: 'resource must be a string' })
  @IsNotEmpty({ message: 'resource is required' })
  resource: string;

  @ApiPropertyOptional({
    example: 'a3f1c9b2-7c4d-4c8a-9c5e-123456789abc',
    description: 'Hospital UUID (kasalxonaga bog‘lanmagan akkauntlar uchun bo‘sh)',
    nullable: true,
  })
  @IsOptional()
  @IsUUID('4', { message: 'hospital_id must be a valid UUID' })
  hospital_id?: string | null;

  @ApiProperty({
    example: 'Kasalxona holati yangilandi: faol emas → faol',
    description: 'Description of action',
  })
  @IsString({ message: 'description must be a string' })
  @IsNotEmpty({ message: 'description is required' })
  description: string;

  @ApiPropertyOptional({
    example: { is_active: false },
  })
  @IsOptional()
  @IsObject({ message: 'old_data must be a valid object' })
  old_data?: Record<string, any>;

  @ApiPropertyOptional({
    example: { is_active: true },
  })
  @IsOptional()
  @IsObject({ message: 'new_data must be a valid object' })
  new_data?: Record<string, any>;

  @ApiProperty({
    example: '192.168.1.10',
    description: 'IP address',
  })
  @IsString({ message: 'ip_address must be a string' })
  @IsNotEmpty({ message: 'ip_address is required' })
  ip_address: string;

  @ApiProperty({
    example: 'Chrome / Windows 10',
    description: 'User agent',
  })
  @IsString({ message: 'user_agent must be a string' })
  @IsNotEmpty({ message: 'user_agent is required' })
  user_agent: string;

  @ApiPropertyOptional({
    example: 'success',
  })
  @IsOptional()
  @IsEnum(LogsStatus)
  status: LogsStatus;
}
