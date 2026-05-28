import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateAdminDto {
  @ApiProperty({
    type: String,
    description: 'User ID (UUID)',
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsUUID('4', { message: 'User id must be a valid UUID' })
  @IsNotEmpty({ message: 'User id is required!' })
  user_id: string;

  @ApiPropertyOptional({
    type: Boolean,
    description: 'Is super admin or not',
    example: false,
    default: false,
  })
  @IsOptional()
  @IsBoolean({ message: 'Invalid boolean value. Expected true or false' })
  is_super?: boolean;

  @ApiPropertyOptional({
    type: String,
    description: 'Hospital ID (UUID)',
    example: 'a1b2c3d4-e5f6-4890-abcd-1234567890ab',
  })
  @IsOptional()
  @IsUUID('4', { message: 'Hospital id must be a valid UUID' })
  hospital_id?: string;

  @ApiPropertyOptional({
    type: String,
    description: 'Admin display name (optional)',
    example: 'Aziz Rahimov',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  full_name?: string;

  @ApiPropertyOptional({
    type: String,
    description: 'Refresh token',
    example: 'refresh_token_example',
  })
  @IsOptional()
  @IsString({ message: 'Refresh token must be a string' })
  refresh_token?: string;
}
