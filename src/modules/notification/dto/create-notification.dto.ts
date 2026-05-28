import {
  IsNotEmpty,
  IsString,
  IsUUID,
  IsBoolean,
  IsOptional,
  IsEnum,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { RecipientType } from '@prisma/client';

export class CreateNotificationDto {
  @ApiPropertyOptional({ example: 'uuid' })
  @IsOptional()
  @IsUUID('4', { message: 'hospital_id must be a valid UUID' })
  hospital_id?: string;

  @ApiProperty({ example: 'doctor', enum: RecipientType })
  @IsEnum(RecipientType, {
    message: 'recipient_type must be admin, doctor or patient',
  })
  recipient_type: RecipientType;

  @ApiPropertyOptional({ example: 'uuid' })
  @IsOptional()
  @IsString({ message: 'recipient_id must be a string' })
  recipient_id?: string;

  @ApiProperty({ example: 'New Appointment' })
  @Transform(({ value }) => value.trim())
  @IsString({ message: 'title must be a string' })
  @IsNotEmpty({ message: 'title is required' })
  title: string;

  @ApiProperty({ example: 'You have new appointment' })
  @Transform(({ value }) => value.trim())
  @IsString({ message: 'message must be a string' })
  @IsNotEmpty({ message: 'message is required' })
  message: string;

  @ApiPropertyOptional({ example: 'uuid' })
  @IsOptional()
  @IsUUID('4', { message: 'category_id must be a valid UUID' })
  category_id?: string;

  @ApiPropertyOptional({ example: 'uuid' })
  @IsOptional()
  @IsUUID('4', { message: 'priority_id must be a valid UUID' })
  priority_id?: string;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean({ message: 'is_read must be a boolean' })
  is_read?: boolean;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean({ message: 'read must be a boolean' })
  read?: boolean;
}