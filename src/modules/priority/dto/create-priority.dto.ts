import { IsNotEmpty, IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

export class CreatePriorityDto {

  @ApiProperty({
    example: 'High',
    description: 'Priority name',
    minLength: 2,
    maxLength: 50,
  })
  @Transform(({ value }) => value.trim())
  @IsString({ message: 'Name must be a string' })
  @IsNotEmpty({ message: 'Name is required' })
  @Length(2, 50, {
    message: 'Name must be between 2 and 50 characters',
  })
  name: string;
}