import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class UpdateDepartmentAiPromptDto {
  @ApiPropertyOptional({ description: 'Department-wide AI intake instructions', maxLength: 12000 })
  @IsOptional()
  @Transform(({ value }) => (value === null || value === undefined ? null : String(value)))
  @IsString()
  @MaxLength(12000)
  ai_system_prompt?: string | null;
}
