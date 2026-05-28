import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsUUID } from 'class-validator';

export class StartIntakeAiDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  session_id: string;

  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  doctor_id: string;

  @ApiProperty()
  @IsString()
  checkin_token: string;
}
