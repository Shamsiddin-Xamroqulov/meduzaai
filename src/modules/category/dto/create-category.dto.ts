import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Length } from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({
    example: 'Cardiology',
    description: 'Category name',
    minLength: 3,
    maxLength: 15,
  })
  @IsString({ message: 'Category name must be a string' })
  @IsNotEmpty({ message: 'Category name is required' })
  @Length(3, 15, { message: 'Category name must be a between 3 and 15' })
  name: string;
}