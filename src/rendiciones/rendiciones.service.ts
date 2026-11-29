import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Rendicion } from './entities/rendicion.entity';
import { RendicionDetalle } from './entities/rendicion-detalle.entity';
import { CreateRendicionDto } from './dto/create-rendicion.dto';
import { Cobrador } from '../cobradores/entities/cobrador.entity';
import { Cupon } from '../cupones/entities/cupon.entity';
import { Socio } from '../socios/entities/socio.entity';
import { EstadoCupon } from '../common/enums/estado-cupon.enum';
import { EstadoSocio } from '../common/enums/estado-socio.enum';

@Injectable()
export class RendicionesService {
  constructor(
    @InjectRepository(Rendicion) private readonly repo: Repository<Rendicion>,
    @InjectRepository(Cobrador) private readonly cobradoresRepo: Repository<Cobrador>,
    @InjectRepository(Cupon) private readonly cuponesRepo: Repository<Cupon>,
    @InjectRepository(Socio) private readonly sociosRepo: Repository<Socio>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Rendición semanal del cobrador (R9). Calcula automáticamente el 10%
   * (configurable) de comisión sobre lo efectivamente recaudado. Si es la
   * última semana del mes, los cupones no cobrados se marcan como
   * DEVUELTO (el cobrador devuelve esos cupones de los socios que no
   * pagaron, según el enunciado). Se ejecuta en una transacción atómica y
   * actualiza la regularización del socio moroso.
   */
  async create(dto: CreateRendicionDto): Promise<Rendicion> {
    return this.dataSource.transaction(async (manager) => {
      const cobrador = await manager.findOne(Cobrador, { where: { id: dto.cobradorId } });
      if (!cobrador) {
        throw new NotFoundException(`No existe un cobrador con id ${dto.cobradorId}.`);
      }

      const detalles: RendicionDetalle[] = [];
      let montoRecaudado = 0;

      for (const item of dto.detalles) {
        const cupon = await manager.findOne(Cupon, {
          where: { id: item.cuponId },
          relations: {
            cobrador: true,
            socio: true
          }
        });
        if (!cupon) {
          throw new NotFoundException(`No existe un cupón con id ${item.cuponId}.`);
        }

        const cobradorCoincide =
          (cupon.cobrador && cupon.cobrador.id === dto.cobradorId) ||
          (cobrador && Number(cupon.zona) === Number(cobrador.zona));

        if (!cobradorCoincide) {
          throw new BadRequestException(`El cupón ${cupon.id} no pertenece a la zona de este cobrador.`);
        }

        if (!cupon.cobrador) {
          cupon.cobrador = cobrador;
        }

        const cobrado = item.cobrado ?? Number(item.importeCobrado) > 0;
        const importe = Number(item.importeCobrado || cupon.montoTotal || 0);

        if (cobrado) {
          cupon.estado = EstadoCupon.PAGADO;
          cupon.fechaPago = cupon.fechaPago || new Date();
          montoRecaudado += importe;

          if (cupon.socio) {
            const socio = await manager.findOne(Socio, { where: { id: cupon.socio.id } });
            if (socio) {
              socio.mesesImpagosConsecutivos = 0;
              if (socio.estado === EstadoSocio.MOROSO || socio.estado === EstadoSocio.SUSPENDIDO) {
                socio.estado = EstadoSocio.ACTIVO;
              }
              await manager.save(socio);
            }
          }
        } else if (dto.esUltimaSemanaDelMes) {
          cupon.estado = EstadoCupon.DEVUELTO;
        }
        await manager.save(cupon);

        const detalle = new RendicionDetalle();
        detalle.cupon = cupon;
        detalle.importeCobrado = importe;
        detalle.cobrado = cobrado;
        detalles.push(detalle);
      }

      const comisionPorcentaje = Number(cobrador.comisionPorcentaje ?? 10);
      const comisionCalculada = Math.round(montoRecaudado * (comisionPorcentaje / 100));
      const montoNeto = montoRecaudado - comisionCalculada;

      const parseDateOnly = (value: string): Date => {
        if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
          const [year, month, day] = value.split('-').map(Number);
          return new Date(year, month - 1, day);
        }
        return new Date(value);
      };

      const rendicion = manager.create(Rendicion, {
        cobrador,
        semanaInicio: parseDateOnly(dto.semanaInicio),
        semanaFin: parseDateOnly(dto.semanaFin),
        montoRecaudado,
        comisionCalculada,
        montoNeto,
        esUltimaSemanaDelMes: dto.esUltimaSemanaDelMes ?? false,
        estado: 'PENDIENTE',
        detalles,
      });

      const guardada = await manager.save(rendicion);
      return guardada;
    });
  }

  async update(id: number, dto: any): Promise<Rendicion> {
    const rendicion = await this.findOne(id);
    if (dto.estado) {
      rendicion.estado = String(dto.estado).toUpperCase();
    }
    await this.repo.save(rendicion);
    return this.findOne(id);
  }

  async aprobar(id: number): Promise<Rendicion> {
    const rendicion = await this.findOne(id);
    rendicion.estado = 'APROBADA';
    await this.repo.save(rendicion);
    return this.findOne(id);
  }

  findAll(cobradorId?: number): Promise<Rendicion[]> {
    return this.repo.find({
      where: cobradorId ? { cobrador: { id: cobradorId } } : {},
      relations: {
        cobrador: true,
        detalles: {
          cupon: {
            socio: true
          }
        }
      },
      order: { fechaRendicion: 'DESC' },
    });
  }

  async findOne(id: number): Promise<Rendicion> {
    const rendicion = await this.repo.findOne({
      where: { id },
      relations: {
        cobrador: true,
        detalles: {
          cupon: {
            socio: true
          }
        }
      },
    });
    if (!rendicion) {
      throw new NotFoundException(`No existe una rendición con id ${id}.`);
    }
    return rendicion;
  }
}
