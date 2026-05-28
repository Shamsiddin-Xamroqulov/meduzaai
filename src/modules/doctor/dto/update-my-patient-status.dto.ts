import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Min } from 'class-validator';

export class UpdateMyPatientStatusDto {
  @ApiProperty({
    example: 'completed',
    enum: ['queue', 'in_progress', 'completed', 'history'],
  })
  @IsIn(['queue', 'in_progress', 'completed', 'history'])
  status: 'queue' | 'in_progress' | 'completed' | 'history';

  @ApiPropertyOptional({ example: 'Gipertenziya, observatsiya tavsiya etildi' })
  @IsOptional()
  @IsString()
  diagnosis?: string;

  @ApiPropertyOptional({ example: "Bemor holati barqaror, 2 haftada qayta ko'rik" })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({ example: 18 })
  @IsOptional()
  @IsInt()
  @Min(0)
  consultationDuration?: number;
}
