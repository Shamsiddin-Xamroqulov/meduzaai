import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
  UseGuards,
  Req,
  ForbiddenException,
} from '@nestjs/common';
import type { Request } from 'express';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/roles.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
} from '@nestjs/swagger';
import type { AuthUserContext } from '../../common/auth/auth-user-context';
import { AuditService } from '../audit/audit.service';

@ApiTags('Users')
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly auditService: AuditService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Create new user' })
  @ApiBody({ type: CreateUserDto })
  @ApiResponse({ status: 201, description: 'User successfully created' })
  @ApiResponse({ status: 409, description: 'User already exists' })
  @HttpCode(201)
  async create(
    @Body() createUserDto: CreateUserDto,
    @Req() req: Request & { user?: AuthUserContext },
  ) {
    const created = await this.usersService.create(createUserDto);
    const hospitalId =
      typeof created === 'object' &&
      created !== null &&
      'hospital_id' in created &&
      (created as { hospital_id: string | null }).hospital_id
        ? (created as { hospital_id: string | null }).hospital_id
        : createUserDto.hospital_id ?? null;
    await this.auditService.recordFromRequest(req, {
      action: 'CREATE',
      resource: 'USER',
      description: `Foydalanuvchi yaratildi: id=${(created as { id?: string }).id ?? (created as { user_id?: string }).user_id ?? ''}`,
      hospitalId: hospitalId ?? undefined,
    });
    return created;
  }

  @Get()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Get all users' })
  @ApiResponse({ status: 200, description: 'List of users' })
  @HttpCode(200)
  findAll() {
    return this.usersService.findAll();
  }

  @Get(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Get user by ID' })
  @ApiParam({
    name: 'id',
    example: 'uuid-string',
    description: 'User ID (UUID)',
  })
  @ApiResponse({ status: 200, description: 'User found' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @HttpCode(200)
  findOne(@Param('id') id: string) {
    return this.usersService.findOne(id);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Update user by ID' })
  @ApiParam({
    name: 'id',
    example: 'uuid-string',
  })
  @ApiBody({ type: UpdateUserDto })
  @ApiResponse({ status: 200, description: 'User updated' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @HttpCode(200)
  async update(
    @Param('id') id: string,
    @Body() updateUserDto: UpdateUserDto,
    @Req() req: Request & { user?: AuthUserContext },
  ) {
    if (req.user?.role === 'HOSPITAL_ADMIN' && id !== req.user.userId) {
      throw new ForbiddenException('Faqat o‘z profilingizni yangilashingiz mumkin');
    }
    const updated = await this.usersService.update(id, updateUserDto);
    await this.auditService.recordFromRequest(req, {
      action: 'UPDATE',
      resource: 'USER',
      description: `Foydalanuvchi yangilandi: id=${id}`,
      new_data: updateUserDto as unknown as Record<string, unknown>,
    });
    return updated;
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SUPER_ADMIN', 'HOSPITAL_ADMIN')
  @ApiOperation({ summary: 'Delete user by ID' })
  @ApiParam({
    name: 'id',
    example: 'uuid-string',
  })
  @ApiResponse({ status: 204, description: 'User deleted' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @HttpCode(204)
  async remove(@Param('id') id: string, @Req() req: Request & { user?: AuthUserContext }) {
    await this.auditService.recordFromRequest(req, {
      action: 'DELETE',
      resource: 'USER',
      description: `Foydalanuvchi o'chirildi: id=${id}`,
    });
    return this.usersService.remove(id);
  }
}
