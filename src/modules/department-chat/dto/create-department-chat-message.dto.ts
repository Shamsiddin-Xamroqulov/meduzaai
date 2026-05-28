import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class CreateDepartmentChatMessageDto {
  @ApiProperty({ example: 'Assalomu alaykum, jamoa!' })
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  body!: string;
}
