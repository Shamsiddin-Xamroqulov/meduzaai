import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { Roles } from '@prisma/client';

export class CreateUserDto {
  @ApiProperty({
    example: '+998901234567',
  })
  @Transform(({ value }) => value?.trim())
  @IsNotEmpty({ message: 'Phone number is required' })
  @IsString()
  @Matches(/^\+998\d{9}$/, {
    message: 'Phone number must be valid (+998XXXXXXXXX)',
  })
  phone_number!: string;

  @ApiProperty({
    example: 'strongPass123',
    minLength: 6,
    maxLength: 12,
  })
  @IsNotEmpty({ message: 'Password is required' })
  @IsString()
  @Length(6, 12)
  password!: string;

  @ApiProperty({
    enum: Roles,
    example: Roles.admin,
    description:
      'admin — kasalxona admini (hospital_id) yoki super admin (is_super: true). super_admin roli yaratishda ishlatilmaydi.',
  })
  @IsNotEmpty({ message: 'Role is required' })
  @IsEnum(Roles, { message: 'Invalid role value' })
  role!: Roles;

  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'true + role admin → super admin (Admins.is_super)',
  })
  @IsOptional()
  @IsBoolean()
  is_super?: boolean;

  @ApiPropertyOptional({
    example: '660e8400-e29b-41d4-a716-446655440111',
  })
  @IsOptional()
  @IsUUID('4', { message: 'Hospital id must be a valid UUID' })
  hospital_id?: string;

  @ApiPropertyOptional({
    example: 'Aziz Rahimov',
    description: 'Optional display name when role is admin',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  full_name?: string;
}
