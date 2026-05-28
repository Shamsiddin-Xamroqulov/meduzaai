import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

class UpdatePatientResponseAnswerDto {
  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440010',
    description: 'Question UUID',
  })
  @IsUUID('4', { message: 'question_id must be a valid UUID' })
  question_id: string;

  @ApiPropertyOptional({
    example: "3 kundan beri bosh og'rig'i bor",
    description: 'Answer text',
  })
  @IsString({ message: 'answer_text must be a string' })
  answer_text: string;
}

export class UpdatePatientResponseDto {
  @ApiPropertyOptional({
    example: '{"workflow":{"status":"queue"}}',
    description: 'Workflow payload',
  })
  @IsOptional()
  @IsString({ message: 'workflow_payload must be a string' })
  workflow_payload?: string;

  @ApiPropertyOptional({
    type: [UpdatePatientResponseAnswerDto],
    description: 'Replace all existing answers with these rows',
  })
  @IsOptional()
  @IsArray({ message: 'answers must be an array' })
  @ValidateNested({ each: true })
  @Type(() => UpdatePatientResponseAnswerDto)
  answers?: UpdatePatientResponseAnswerDto[];
}
