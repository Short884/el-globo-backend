jest.mock('@nestjs/common', () => {
  class HttpError extends Error {
    constructor(message?: string) {
      super(message);
      this.name = new.target.name;
    }
  }
  return {
    Injectable: () => () => undefined,
    BadRequestException: class BadRequestException extends HttpError {},
    ConflictException: class ConflictException extends HttpError {},
    NotFoundException: class NotFoundException extends HttpError {},
  };
});

jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

import { BadRequestException, ConflictException } from '@nestjs/common';
import { CobradoresService } from './cobradores.service';
import { ZonaCobro } from '../common/enums/zona-cobro.enum';

describe('CobradoresService', () => {
  const mockRepo = {
    findOne: jest.fn(),
    find: jest.fn(),
    create: jest.fn((dto) => dto),
    save: jest.fn(async (entity) => ({ id: 10, ...entity })),
    remove: jest.fn(),
  };

  let service: CobradoresService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new CobradoresService(mockRepo as any);
  });

  it('consulta la zona como string ("3") para evitar que MySQL la trate como índice 1-based del ENUM', async () => {
    mockRepo.findOne.mockResolvedValue(null);

    const creado = await service.create({
      nombre: 'Carlos',
      apellido: 'Rodríguez',
      correo: 'rodriguez@elglobo.com.ar',
      zona: ZonaCobro.ZONA_3,
      comisionPorcentaje: 10,
    });

    expect(mockRepo.findOne).toHaveBeenNthCalledWith(1, { where: { zona: '3' } });
    expect(mockRepo.findOne).toHaveBeenNthCalledWith(2, {
      where: { correo: 'rodriguez@elglobo.com.ar' },
    });
    expect(creado).toMatchObject({ id: 10, zona: ZonaCobro.ZONA_3 });
  });

  it('lanza ConflictException si la zona consultada como string ya está ocupada', async () => {
    mockRepo.findOne.mockResolvedValueOnce({ id: 3, zona: ZonaCobro.ZONA_3 });

    await expect(
      service.create({
        nombre: 'Nuevo',
        apellido: 'Cobrador',
        correo: 'nuevo@elglobo.com.ar',
        zona: ZonaCobro.ZONA_3,
      }),
    ).rejects.toThrow(ConflictException);

    expect(mockRepo.findOne).toHaveBeenCalledWith({ where: { zona: '3' } });
  });

  it('rechaza asignar Zona 0 al crear un cobrador', async () => {
    await expect(
      service.create({
        nombre: 'Test',
        apellido: 'Club',
        correo: 'club@elglobo.com.ar',
        zona: ZonaCobro.ZONA_0,
      }),
    ).rejects.toThrow(BadRequestException);
  });
});
