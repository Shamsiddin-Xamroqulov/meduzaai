import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsNotEmpty,
  IsString,
  IsUUID,
  Length,
  IsOptional,
  IsObject,
} from 'class-validator';
import { Transform } from 'class-transformer';

export class CreateAnswerDto {
  @ApiProperty({
    type: String,
    description: 'Patient response ID',
    example: 'a1b2c3d4-e5f6-7890-abcd-1234567890ab',
  })
  @IsUUID('4', { message: 'Patient response id must be a valid UUID' })
  @IsNotEmpty({ message: 'Patient response id is required' })
  patient_response_id!: string;

  @ApiProperty({
    type: String,
    description: 'Question ID',
    example: 'b2c3d4e5-f6a7-8901-bcde-234567890abc',
  })
  @IsUUID('4', { message: 'Question id must be a valid UUID' })
  @IsNotEmpty({ message: 'Question id is required' })
  question_id!: string;

  @ApiProperty({
    type: String,
    description: 'Answer text',
    example: 'Ha, bosh og‘rig‘i 3 kundan beri davom etmoqda',
    minLength: 1,
    maxLength: 500,
  })
  @Transform(({ value }) => value?.trim())
  @IsString({ message: 'Answer text must be a string' })
  @IsNotEmpty({ message: 'Answer text is required' })
  @Length(1, 500, {
    message: 'Answer text must be between 1 and 500 characters',
  })
  answer_text!: string;

  @ApiPropertyOptional({
    description: 'Answer JSON (optional)',
    example: { pain_level: 3, symptoms: ['headache', 'fatigue'] },
  })
  @IsOptional()
  @IsObject({ message: 'Answer JSON must be an object' })
  answer_json?: any;
}