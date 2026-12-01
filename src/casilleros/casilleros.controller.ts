import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CasillerosService } from './casilleros.service';
import { CreateCasilleroDto } from './dto/create-casillero.dto';
import { QueryCasilleroDto } from './dto/query-casillero.dto';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AuthenticatedUser } from '../auth/interfaces/authenticated-user.interface';
import { Role } from '../common/enums/role.enum';
import { RolesGuard } from '../common/guards/roles.guard';

@ApiTags('Casilleros')
@ApiBearerAuth()
@UseGuards(RolesGuard)
@Controller('casilleros')
export class CasillerosController {
  constructor(private readonly service: CasillerosService) {}

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateCasilleroDto) {
    return this.service.create(dto);
  }

  @Get()
  @Roles(Role.ADMIN, Role.COBRADOR, Role.SOCIO)
  findAll(@Query() query: QueryCasilleroDto) {
    return this.service.findAll(query);
  }

  @Get(':id')
  @Roles(Role.ADMIN, Role.COBRADOR, Role.SOCIO)
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.service.findOne(id);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.SOCIO)
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateCasilleroDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    if (user.role === Role.SOCIO) {
      if (!user.socioId) {
        throw new ForbiddenException('Tu usuario no está vinculado a un perfil de socio.');
      }

      // Si envía socioId en null, undefined o 0 -> solicita liberar el casillero
      if (dto.socioId === null || dto.socioId === undefined || Number(dto.socioId) === 0) {
        return this.service.liberar(id, Number(user.socioId));
      }

      // Si envía un socioId -> solicita ocupar el casillero
      if (Number(dto.socioId) !== Number(user.socioId)) {
        throw new ForbiddenException('Sólo puedes ocupar un casillero a tu propio nombre.');
      }

      return this.service.alquilar(id, Number(user.socioId));
    }

    return this.service.update(id, dto);
  }
}
