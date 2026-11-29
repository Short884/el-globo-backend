import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsInt } from 'class-validator';
import { RolGrupoFamiliar } from '../../common/enums/rol-grupo-familiar.enum';

/**
 * Vincula un socio existente (que aún no pertenece a ningún grupo familiar)
 * al grupo familiar de un socio base, creándolo si todavía no existía.
 */
export class VincularIntegranteDto {
  @ApiProperty({ description: 'Id del socio titular/base al que se vincula el familiar.' })
  @IsInt()
  socioBaseId: number;

  @ApiProperty({ description: 'Id del socio sin grupo familiar que se incorpora.' })
  @IsInt()
  familiarId: number;

  @ApiProperty({ enum: RolGrupoFamiliar, description: 'Rol del familiar incorporado (CONYUGE o HIJO).' })
  @IsEnum(RolGrupoFamiliar)
  rolFamiliar: RolGrupoFamiliar;
}

