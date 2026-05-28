import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateDoctorIntakePromptDto {
  @ApiPropertyOptional({
    description: 'Personal AI intake instructions for this doctor’s patients only',
    maxLength: 8000,
  })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === undefined ? null : String(value)))
  @IsString()
  @MaxLength(8000)
  ai_intake_prompt?: string | null;
}
