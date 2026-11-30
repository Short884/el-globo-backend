import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcrypt';
import { Not, Repository } from 'typeorm';
import { User } from './entities/user.entity';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { Role } from '../common/enums/role.enum';

@Injectable()
export class UsersService {
  constructor(@InjectRepository(User) private readonly repo: Repository<User>) {}

  async create(dto: CreateUserDto): Promise<User> {
    const existente = await this.repo.findOne({ where: { email: dto.email } });
    if (existente) {
      throw new BadRequestException('Ya existe un usuario con ese correo electrónico.');
    }

    if (dto.role === Role.SOCIO && !dto.socioId) {
      throw new BadRequestException('Un usuario SOCIO debe estar vinculado a un socioId.');
    }
    if (dto.role === Role.INSTRUCTOR && !dto.instructorId) {
      throw new BadRequestException('Un usuario INSTRUCTOR debe estar vinculado a un instructorId.');
    }
    if (dto.role === Role.COBRADOR && !dto.cobradorId) {
      throw new BadRequestException('Un usuario COBRADOR debe estar vinculado a un cobradorId.');
    }

    const user = this.repo.create({
      email: dto.email,
      password: await bcrypt.hash(dto.password, 10),
      role: dto.role,
      socio: dto.socioId ? ({ id: dto.socioId } as any) : null,
      instructor: dto.instructorId ? ({ id: dto.instructorId } as any) : null,
      cobrador: dto.cobradorId ? ({ id: dto.cobradorId } as any) : null,
      createdAt: new Date(),
    });

    return this.repo.save(user);
  }

  findAll(): Promise<User[]> {
    return this.repo.find({
      relations: {
        socio: true,
        instructor: true,
        cobrador: true,
      },
    });
  }

  async update(id: number, dto: UpdateUserDto): Promise<User> {
    const user = await this.repo.findOne({
      where: { id },
      relations: {
        socio: true,
        instructor: true,
        cobrador: true,
      },
    });

    if (!user) {
      throw new NotFoundException(`No se encontró el usuario con ID #${id}.`);
    }

    // Validar que el email no esté en uso por otro usuario distinto
    if (dto.email && dto.email !== user.email) {
      const emailOcupado = await this.repo.findOne({
        where: { email: dto.email, id: Not(id) },
      });
      if (emailOcupado) {
        throw new BadRequestException('Ya existe otro usuario con ese correo electrónico.');
      }
      user.email = dto.email;
    }

    const targetRole = dto.role ?? user.role;

    // Validar entidad vinculada según el rol final
    const finalSocioId = dto.socioId !== undefined ? dto.socioId : user.socio?.id ?? null;
    const finalInstructorId =
      dto.instructorId !== undefined ? dto.instructorId : user.instructor?.id ?? null;
    const finalCobradorId =
      dto.cobradorId !== undefined ? dto.cobradorId : user.cobrador?.id ?? null;

    if (targetRole === Role.SOCIO && !finalSocioId) {
      throw new BadRequestException('Un usuario SOCIO debe estar vinculado a un socioId.');
    }
    if (targetRole === Role.INSTRUCTOR && !finalInstructorId) {
      throw new BadRequestException('Un usuario INSTRUCTOR debe estar vinculado a un instructorId.');
    }
    if (targetRole === Role.COBRADOR && !finalCobradorId) {
      throw new BadRequestException('Un usuario COBRADOR debe estar vinculado a un cobradorId.');
    }

    user.role = targetRole;

    // Actualizar contraseña solo si se envió una nueva
    if (dto.password && dto.password.trim() !== '') {
      user.password = await bcrypt.hash(dto.password.trim(), 10);
    }

    // Actualizar relaciones exclusivas según el rol
    user.socio = targetRole === Role.SOCIO && finalSocioId ? ({ id: finalSocioId } as any) : null;
    user.instructor =
      targetRole === Role.INSTRUCTOR && finalInstructorId
        ? ({ id: finalInstructorId } as any)
        : null;
    user.cobrador =
      targetRole === Role.COBRADOR && finalCobradorId ? ({ id: finalCobradorId } as any) : null;

    return this.repo.save(user);
  }

  async deactivate(id: number): Promise<User> {
    const user = await this.repo.findOneByOrFail({ id });
    user.activo = false;
    return this.repo.save(user);
  }

  async remove(id: number): Promise<{ deleted: boolean }> {
    const user = await this.repo.findOneBy({ id });
    if (!user) {
      throw new NotFoundException(`No se encontró el usuario con ID #${id}.`);
    }
    await this.repo.remove(user);
    return { deleted: true };
  }
}