import {
  IsNotEmpty,
  IsString,
  Length,
  IsUUID,
  IsEnum,
  IsBoolean,
  IsInt,
  Min,
  IsOptional,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionType } from '@prisma/client';

export class CreateQuestionDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Department UUID',
  })
  @IsUUID('4', { message: 'department_id must be a valid UUID' })
  department_id: string;

  @ApiProperty({
    example: 'How satisfied are you with the hospital service?',
    minLength: 5,
    maxLength: 255,
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'text must be a string' })
  @IsNotEmpty({ message: 'text is required' })
  @Length(5, 255, {
    message: 'text must be between 5 and 255 characters',
  })
  text: string;

  @ApiProperty({
    example: QuestionType.SELECT,
    enum: QuestionType,
  })
  @IsEnum(QuestionType, {
    message:
      'type must be one of: TEXT, TEXTAREA, NUMBER, SELECT, RADIO, CHECKBOX, DATE',
  })
  type: QuestionType;

  @ApiProperty({
    example: true,
    default: false,
  })
  @IsNotEmpty({ message: 'is_required is required' })
  @IsBoolean({ message: 'is_required must be a boolean' })
  is_required: boolean;

  @ApiProperty({
    example: 1,
    description: 'Question order',
  })
  @Type(() => Number)
  @IsInt({ message: 'order must be an integer' })
  @Min(1, { message: 'order must be at least 1' })
  order: number;
}
