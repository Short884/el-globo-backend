import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { GrupoFamiliar } from './entities/grupo-familiar.entity';
import { CreateGrupoFamiliarDto } from './dto/create-grupo-familiar.dto';
import { VincularIntegranteDto } from './dto/vincular-integrante.dto';
import { Socio } from '../socios/entities/socio.entity';
import { RolGrupoFamiliar } from '../common/enums/rol-grupo-familiar.enum';
import { ConfiguracionService } from '../configuracion/configuracion.service';

@Injectable()
export class GruposFamiliaresService {
  constructor(
    @InjectRepository(GrupoFamiliar) private readonly repo: Repository<GrupoFamiliar>,
    @InjectRepository(Socio) private readonly sociosRepo: Repository<Socio>,
    private readonly configuracionService: ConfiguracionService,
  ) {}

  /**
   * Da de alta el Plan Grupo Familiar (R4): un matrimonio con hijos paga una
   * única cuota fija ($80.000 por defecto) y recibe un solo recibo para
   * todo el grupo. Los socios ya deben existir en el padrón.
   */
  async create(dto: CreateGrupoFamiliarDto): Promise<GrupoFamiliar> {
    const ids = [dto.titularId, dto.conyugeId, ...dto.hijosIds];
    const idsUnicos = new Set(ids);
    if (idsUnicos.size !== ids.length) {
      throw new BadRequestException('Un socio no puede figurar dos veces en el mismo grupo familiar.');
    }

    const socios = await this.sociosRepo.find({
      where: ids.map((id) => ({ id })),
      relations: {
        grupoFamiliar: true
      },
    });
    if (socios.length !== ids.length) {
      throw new NotFoundException('Alguno de los socios indicados no existe en el padrón.');
    }

    const yaAgrupado = socios.find((s) => s.grupoFamiliar !== null && s.grupoFamiliar !== undefined);
    if (yaAgrupado) {
      throw new BadRequestException(
        `El socio ${yaAgrupado.apellido}, ${yaAgrupado.nombre} ya pertenece a otro grupo familiar.`,
      );
    }

    const config = await this.configuracionService.getOrCreate();
    const grupo = await this.repo.save(
      this.repo.create({ cuotaGrupal: dto.cuotaGrupal ?? config.cuotaGrupoFamiliar }),
    );

    const asignarRol = (socio: Socio, rol: RolGrupoFamiliar) => {
      socio.grupoFamiliar = grupo;
      socio.rolGrupoFamiliar = rol;
    };

    const titular = socios.find((s) => s.id === dto.titularId)!;
    const conyuge = socios.find((s) => s.id === dto.conyugeId)!;
    asignarRol(titular, RolGrupoFamiliar.TITULAR);
    asignarRol(conyuge, RolGrupoFamiliar.CONYUGE);
    for (const hijoId of dto.hijosIds) {
      asignarRol(socios.find((s) => s.id === hijoId)!, RolGrupoFamiliar.HIJO);
    }

    await this.sociosRepo.save(socios);
    return this.findOne(grupo.id);
  }

  /**
   * Vincula un socio existente sin grupo familiar al grupo de `socioBaseId`
   * (creando el grupo familiar si el socio base aún no tenía uno).
   */
  async vincularIntegrante(dto: VincularIntegranteDto): Promise<GrupoFamiliar> {
    if (dto.socioBaseId === dto.familiarId) {
      throw new BadRequestException('Un socio no puede vincularse consigo mismo.');
    }
    if (dto.rolFamiliar === RolGrupoFamiliar.TITULAR) {
      throw new BadRequestException('El familiar vinculado debe tener rol CONYUGE o HIJO.');
    }

    const [socioBase, familiar] = await Promise.all([
      this.sociosRepo.findOne({
        where: { id: dto.socioBaseId },
        relations: { grupoFamiliar: true },
      }),
      this.sociosRepo.findOne({
        where: { id: dto.familiarId },
        relations: { grupoFamiliar: true },
      }),
    ]);

    if (!socioBase) {
      throw new NotFoundException(`No existe un socio con id ${dto.socioBaseId}.`);
    }
    if (!familiar) {
      throw new NotFoundException(`No existe un socio con id ${dto.familiarId}.`);
    }
    if (familiar.grupoFamiliar) {
      throw new BadRequestException(
        `El socio ${familiar.apellido}, ${familiar.nombre} ya pertenece a otro grupo familiar.`,
      );
    }

    let grupo = socioBase.grupoFamiliar;
    const sociosAGuardar: Socio[] = [];

    if (!grupo) {
      const config = await this.configuracionService.getOrCreate();
      grupo = await this.repo.save(
        this.repo.create({ cuotaGrupal: config.cuotaGrupoFamiliar }),
      );
      socioBase.grupoFamiliar = grupo;
      socioBase.rolGrupoFamiliar = RolGrupoFamiliar.TITULAR;
      sociosAGuardar.push(socioBase);
    }

    familiar.grupoFamiliar = grupo;
    familiar.rolGrupoFamiliar = dto.rolFamiliar;
    sociosAGuardar.push(familiar);

    await this.sociosRepo.save(sociosAGuardar);
    return this.findOne(grupo.id);
  }

  findAll(): Promise<GrupoFamiliar[]> {
    return this.repo.find({ relations: {
        integrantes: true
      }});
  }

  async findOne(id: number): Promise<GrupoFamiliar> {
    const grupo = await this.repo.findOne({ where: { id }, relations: {integrantes: true}});
    if (!grupo) {
      throw new NotFoundException(`No existe un grupo familiar con id ${id}.`);
    }
    return grupo;
  }

  /** Quita a un socio del grupo familiar (vuelve a pagar su cuota individual). */
  async quitarIntegrante(grupoId: number, socioId: number): Promise<GrupoFamiliar> {
    const grupo = await this.findOne(grupoId);
    const socio = grupo.integrantes.find((s) => s.id === socioId);
    if (!socio) {
      throw new NotFoundException('El socio indicado no pertenece a este grupo familiar.');
    }
    socio.grupoFamiliar = null;
    socio.rolGrupoFamiliar = null;
    await this.sociosRepo.save(socio);
    return this.findOne(grupoId);
  }
}
