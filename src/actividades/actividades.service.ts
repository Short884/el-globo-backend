import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Actividad } from './entities/actividad.entity';
import { CreateActividadDto } from './dto/create-actividad.dto';
import { UpdateActividadDto } from './dto/update-actividad.dto';
import { ConfiguracionService } from '../configuracion/configuracion.service';
import { EstadoSocio } from '../common/enums/estado-socio.enum';

@Injectable()
export class ActividadesService {
  constructor(
    @InjectRepository(Actividad) private readonly repo: Repository<Actividad>,
    private readonly configuracionService: ConfiguracionService,
  ) {}

  /** Registro de actividades (R5). El club ofrece un máximo configurable (20 por defecto). */
  async create(dto: CreateActividadDto): Promise<Actividad> {
    const config = await this.configuracionService.getOrCreate();
    const totalActuales = await this.repo.count({ where: { activa: true } });
    if (totalActuales >= config.totalActividades) {
      throw new BadRequestException(
        `El club tiene un máximo configurado de ${config.totalActividades} actividades deportivas.`,
      );
    }

    const actividad = this.repo.create({
      ...dto,
      horaInicio: dto.horaInicio?.trim() ? dto.horaInicio : undefined,
      horaFin: dto.horaFin?.trim() ? dto.horaFin : undefined,
      instructor: dto.instructorId ? ({ id: dto.instructorId } as any) : null,
    });
    const saved = await this.repo.save(actividad);
    return this.findOne(saved.id);
  }

  /** Vitrina pública de actividades (Invitado / Usuario Externo, CUD-01). */
  async findAll(soloActivas = false): Promise<Actividad[]> {
    const actividades = await this.repo.find({
      where: soloActivas ? { activa: true } : {},
      relations: {
        instructor: true,
        inscripciones: {
          socio: true,
        },
      },
      order: { turno: 'ASC', nombre: 'ASC' },
    });

    return actividades.map((act) => {
      const activas = (act.inscripciones || []).filter(
        (i) => i.activa !== false && (!i.socio || i.socio.estado !== EstadoSocio.BAJA),
      );
      return {
        ...act,
        cupoOcupado: activas.length,
        inscriptosCount: activas.length,
      };
    }) as any;
  }

  async findOne(id: number): Promise<Actividad> {
    const actividad = await this.repo.findOne({
      where: { id },
      relations: {
        instructor: true,
        inscripciones: {
          socio: true,
        },
      },
    });
    if (!actividad) {
      throw new NotFoundException(`No existe una actividad con id ${id}.`);
    }
    const activas = (actividad.inscripciones || []).filter(
      (i) => i.activa !== false && (!i.socio || i.socio.estado !== EstadoSocio.BAJA),
    );
    return {
      ...actividad,
      cupoOcupado: activas.length,
      inscriptosCount: activas.length,
    } as any;
  }

  async update(id: number, dto: UpdateActividadDto): Promise<Actividad> {
    const actividad = await this.repo.findOne({
      where: { id },
      relations: { instructor: true },
    });
    if (!actividad) {
      throw new NotFoundException(`No existe una actividad con id ${id}.`);
    }

    const { instructorId, horaInicio, horaFin, diasSemana, descripcion, cupoMaximo, ...rest } = dto as any;
    Object.assign(actividad, rest);

    if (descripcion !== undefined) {
      actividad.descripcion = descripcion && String(descripcion).trim() ? String(descripcion).trim() : (null as any);
    }
    if (diasSemana !== undefined) {
      actividad.diasSemana = diasSemana && String(diasSemana).trim() ? String(diasSemana).trim() : (null as any);
    }
    if (horaInicio !== undefined) {
      actividad.horaInicio = horaInicio && String(horaInicio).trim() ? String(horaInicio).trim() : (null as any);
    }
    if (horaFin !== undefined) {
      actividad.horaFin = horaFin && String(horaFin).trim() ? String(horaFin).trim() : (null as any);
    }
    if (cupoMaximo !== undefined) {
      actividad.cupoMaximo = cupoMaximo ?? null;
    }
    if (instructorId !== undefined) {
      actividad.instructor = instructorId ? ({ id: Number(instructorId) } as any) : null;
    }

    const saved = await this.repo.save(actividad);
    return this.findOne(saved.id);
  }

  async remove(id: number): Promise<{ message: string }> {
    const actividad = await this.findOne(id);
    actividad.activa = false;
    await this.repo.save(actividad);
    return { message: `La actividad "${actividad.nombre}" fue dada de baja.` };
  }

  /**
   * Listado ordenado por actividad deportiva y horario con los socios que
   * la practican, usado como registro de asistencia por los instructores.
   */
  async listadoAsistencia(instructorId?: number): Promise<Actividad[]> {
    const whereClause: any = { activa: true };
    if (instructorId) {
      whereClause.instructor = { id: instructorId };
    }
    return this.repo.find({
      relations: {
        instructor: true,
        inscripciones: {
          socio: true,
        }
      },
      where: whereClause,
      order: { turno: 'ASC', horaInicio: 'ASC', nombre: 'ASC' },
    });
  }
}
