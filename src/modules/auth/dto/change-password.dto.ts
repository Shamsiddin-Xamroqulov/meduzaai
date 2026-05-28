import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Length } from 'class-validator';

export class ChangePasswordDto {
  @ApiProperty({
    example: 'oldPass123',
    description: 'Current password',
  })
  @IsString({ message: 'Old password must be a string' })
  @IsNotEmpty({ message: 'Old password is required' })
  oldPassword: string;

  @ApiProperty({
    example: 'newPass123',
    description: 'New password',
    minLength: 6,
    maxLength: 64,
  })
  @IsString({ message: 'New password must be a string' })
  @IsNotEmpty({ message: 'New password is required' })
  @Length(6, 64, { message: 'New password must be between 6 and 64 characters' })
  newPassword: string;

  @ApiProperty({
    example: 'newPass123',
    description: 'Confirm new password',
  })
  @IsString({ message: 'Confirm password must be a string' })
  @IsNotEmpty({ message: 'Confirm password is required' })
  confirmPassword: string;
}
