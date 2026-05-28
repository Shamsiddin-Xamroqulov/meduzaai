import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString } from 'class-validator';

export class UpdateDoctorAvatarDto {
  @ApiProperty({
    example: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAA...',
    description: 'Doctor avatar URL or base64 content',
  })
  @IsNotEmpty({ message: 'Avatar url is required' })
  @IsString({ message: 'Avatar url must be a string' })
  avatar_url!: string;
}
