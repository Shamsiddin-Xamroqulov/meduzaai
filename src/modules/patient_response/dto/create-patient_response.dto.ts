import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  ValidateNested,
  IsObject,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

function trimIfString(value: unknown): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

class PatientResponseAnswerDto {
  @IsUUID('4')
  @IsNotEmpty()
  question_id: string;

  @Transform(({ value }) => trimIfString(value))
  @IsString()
  @IsNotEmpty()
  answer_text: string;
}

export class CreatePatientResponseDto {
  @IsUUID('4')
  @IsNotEmpty()
  doctor_id: string;

  @IsUUID('4')
  @IsNotEmpty()
  hospital_id: string;

  @IsUUID('4')
  @IsNotEmpty()
  department_id: string;

  @IsUUID('4')
  @IsNotEmpty()
  patient_id: string;

  @IsOptional()
  @Transform(({ value }) => trimIfString(value))
  @IsString()
  @Length(3, 5000)
  workflow_payload?: string;

  // ===== RELATIONS =====

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PatientResponseAnswerDto)
  answers?: PatientResponseAnswerDto[];
}