import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID } from 'class-validator';

export class IntakeAiMessageDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  session_id: string;

  @ApiProperty()
  @IsString()
  message: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  doctor_id: string;

  @ApiProperty()
  @IsString()
  checkin_token: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  language?: string;
}
