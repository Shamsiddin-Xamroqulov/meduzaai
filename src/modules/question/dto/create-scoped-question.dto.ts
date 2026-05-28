import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { QuestionAnswerMode } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, IsUUID, Length, Min } from 'class-validator';

export class CreateScopedQuestionDto {
  @ApiProperty({
    example: 'Qon bosimi oshdimi?',
    description: 'Question text',
  })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(3, 500)
  text: string;

  @ApiPropertyOptional({
    example: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  order?: number;

  @ApiPropertyOptional({
    enum: QuestionAnswerMode,
    default: QuestionAnswerMode.YES_NO,
  })
  @IsOptional()
  @IsEnum(QuestionAnswerMode)
  answer_mode?: QuestionAnswerMode;

  @ApiPropertyOptional({
    example: false,
    description: 'When FREE_TEXT mode is used this can be false.',
  })
  @IsOptional()
  is_required?: boolean;
}

export class CreateTemplateQuestionDto extends CreateScopedQuestionDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
  })
  @IsUUID()
  department_id: string;
}
