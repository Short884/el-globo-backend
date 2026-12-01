import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Casillero } from './entities/casillero.entity';
import { CreateCasilleroDto } from './dto/create-casillero.dto';
import { QueryCasilleroDto } from './dto/query-casillero.dto';
import { OrdenCasillero } from '../common/enums/orden-casillero.enum';
import { EstadoSocio } from '../common/enums/estado-socio.enum';
import { Socio } from '../socios/entities/socio.entity';
import { ConfiguracionService } from '../configuracion/configuracion.service';

@Injectable()
export class CasillerosService {
  constructor(
    @InjectRepository(Casillero) private readonly repo: Repository<Casillero>,
    @InjectRepository(Socio) private readonly sociosRepo: Repository<Socio>,
    private readonly configuracionService: ConfiguracionService,
  ) {}

  /** Alta manual de un casillero individual (uso administrativo puntual). */
  async create(dto: CreateCasilleroDto): Promise<Casillero> {
    const config = await this.configuracionService.getOrCreate();
    const total = await this.repo.count();
    if (total >= config.totalCasilleros) {
      throw new BadRequestException(`El club dispone de un total de ${config.totalCasilleros} casilleros.`);
    }
    const existente = await this.repo.findOne({ where: { numero: dto.numero } });
    if (existente) {
      throw new ConflictException(`Ya existe el casillero número ${dto.numero}.`);
    }
    return this.repo.save(
      this.repo.create({ numero: dto.numero, costoMensual: dto.costoMensual ?? config.costoCasillero }),
    );
  }

  /** Listado de socios que ocupan casillero (alfabético o por número, según el enunciado). */
  async findAll(query: QueryCasilleroDto): Promise<Casillero[]> {
    const qb = this.repo.createQueryBuilder('casillero').leftJoinAndSelect('casillero.socioId', 'socio');

    if (query.orden === OrdenCasillero.ALFABETICO) {
      qb.orderBy('CASE WHEN socio.id IS NULL THEN 1 ELSE 0 END', 'ASC')
        .addOrderBy('socio.apellido', 'ASC')
        .addOrderBy('socio.nombre', 'ASC');
    } else {
      qb.orderBy('casillero.numero', 'ASC');
    }

    return qb.getMany();
  }

  async findOne(id: number): Promise<Casillero> {
    const casillero = await this.repo.findOne({ where: { id }, relations: {socioId: true}});
    if (!casillero) {
      throw new NotFoundException(`No existe un casillero con id ${id}.`);
    }
    return casillero;
  }

  /** Alquilar un casillero disponible a un socio (relación 1:1). */
  async alquilar(casilleroId: number, socioId: number): Promise<Casillero> {
    const casillero = await this.findOne(casilleroId);
    if (casillero.socioId) {
      throw new ConflictException(`El casillero ${casillero.numero} ya está alquilado.`);
    }

    const socioConCasillero = await this.repo.findOne({ where: { socioId: { id: socioId } } });
    if (socioConCasillero) {
      throw new ConflictException('El socio ya tiene un casillero alquilado.');
    }

    const socio = await this.sociosRepo.findOne({ where: { id: socioId } });
    if (!socio) {
      throw new NotFoundException(`No existe un socio con id ${socioId}.`);
    }
    if (socio.estado === EstadoSocio.SUSPENDIDO || socio.estado === EstadoSocio.BAJA) {
      throw new BadRequestException(
        'No se puede asignar un casillero a un socio suspendido o dado de baja.',
      );
    }

    casillero.socioId = socio;
    casillero.fechaAlquiler = new Date();
    const guardado = await this.repo.save(casillero);
    return this.findOne(guardado.id);
  }

  /** Libera el casillero (el socio deja de pagarlo en el próximo cupón). */
  async liberar(casilleroId: number, socioIdSolicitante?: number): Promise<Casillero> {
    const casillero = await this.findOne(casilleroId);

    if (socioIdSolicitante !== undefined) {
      if (!casillero.socioId || Number(casillero.socioId.id) !== Number(socioIdSolicitante)) {
        throw new ForbiddenException('No tienes permiso para liberar un casillero que no te pertenece.');
      }
    }

    casillero.socioId = null;
    casillero.fechaAlquiler = null;
    const guardado = await this.repo.save(casillero);
    return this.findOne(guardado.id);
  }

  async update(id: number, dto: CreateCasilleroDto): Promise<Casillero> {
    const casillero = await this.findOne(id);
    if (dto.numero !== undefined) {
      casillero.numero = dto.numero;
    }
    if (dto.costoMensual !== undefined) {
      casillero.costoMensual = dto.costoMensual;
    }
    if (dto.fechaAlquiler !== undefined) {
      casillero.fechaAlquiler = dto.fechaAlquiler ? new Date(dto.fechaAlquiler) : null;
    }
    if (dto.socioId !== undefined) {
      if (dto.socioId === null || Number(dto.socioId) === 0) {
        casillero.socioId = null;
        casillero.fechaAlquiler = null;
      } else {
        const socio = await this.sociosRepo.findOne({ where: { id: Number(dto.socioId) } });
        if (!socio) {
          throw new NotFoundException(`No existe un socio con id ${dto.socioId}.`);
        }
        casillero.socioId = socio;
        if (!casillero.fechaAlquiler) {
          casillero.fechaAlquiler = new Date();
        }
      }
    }
    const guardado = await this.repo.save(casillero);
    return this.findOne(guardado.id);
  }
}
