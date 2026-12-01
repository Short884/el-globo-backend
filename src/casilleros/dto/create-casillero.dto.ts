import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsOptional, IsNumber, Min, IsString, ValidateIf } from 'class-validator';

export class CreateCasilleroDto {
  @ApiProperty({ required: false })
  @IsOptional()
  @IsInt()
  @Min(1)
  numero?: number;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsInt()
  socioId?: number | null;

  @ApiProperty({ required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  fechaAlquiler?: string | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  costoMensual?: number;
}