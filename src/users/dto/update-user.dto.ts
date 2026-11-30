import { PartialType } from '@nestjs/swagger';
import { IsInt, IsOptional } from 'class-validator';
import { CreateUserDto } from './create-user.dto';

export class UpdateUserDto extends PartialType(CreateUserDto) {
  @IsOptional()
  @IsInt()
  socioId?: number | undefined;

  @IsOptional()
  @IsInt()
  instructorId?: number | undefined;

  @IsOptional()
  @IsInt()
  cobradorId?: number | undefined;
}