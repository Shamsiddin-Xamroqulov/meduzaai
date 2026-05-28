import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import { RolesGuard } from '../../common/auth/roles.guard';
import { Roles } from '../../common/auth/roles.decorator';
import type { AuthUserContext } from '../../common/auth/auth-user-context';
import { DepartmentChatService } from './department-chat.service';
import { CreateDepartmentChatMessageDto } from './dto/create-department-chat-message.dto';

@ApiTags('Department chat')
@Controller('department-chat')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DepartmentChatController {
  constructor(private readonly departmentChatService: DepartmentChatService) {}

  @Get('me/summary')
  @Roles('DOCTOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'Current doctor department chat summary' })
  getMySummary(@Req() req: Request & { user?: AuthUserContext }) {
    return this.departmentChatService.getMySummary(req.user!);
  }

  @Get('me/members')
  @Roles('DOCTOR')
  @HttpCode(200)
  @ApiOperation({ summary: 'Doctors in current doctor department (for group UI)' })
  getMyMembers(@Req() req: Request & { user?: AuthUserContext }) {
    return this.departmentChatService.getMyMembers(req.user!);
  }

  @Get('me/messages')
  @Roles('DOCTOR')
  @HttpCode(200)
  @ApiQuery({ name: 'cursor', required: false })
  getMyMessages(
    @Req() req: Request & { user?: AuthUserContext },
    @Query('cursor') cursor?: string,
  ) {
    return this.departmentChatService.listMyMessages(req.user!, cursor);
  }

  @Post('me/messages')
  @Roles('DOCTOR')
  @HttpCode(201)
  @ApiOperation({ summary: 'Post message to own department chat' })
  postMyMessage(
    @Req() req: Request & { user?: AuthUserContext },
    @Body() dto: CreateDepartmentChatMessageDto,
  ) {
    return this.departmentChatService.postMyMessage(req.user!, dto.body);
  }

  @Post('me/mark-read')
  @Roles('DOCTOR')
  @HttpCode(200)
  markMyRead(@Req() req: Request & { user?: AuthUserContext }) {
    return this.departmentChatService.markMyRead(req.user!);
  }

  @Get('rooms')
  @Roles('HOSPITAL_ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'Department chat rooms in hospital admin hospital' })
  listHospitalRooms(@Req() req: Request & { user?: AuthUserContext }) {
    return this.departmentChatService.listHospitalRooms(req.user!);
  }

  @Get('rooms/all')
  @Roles('SUPER_ADMIN')
  @HttpCode(200)
  @ApiOperation({ summary: 'All department chat rooms (super admin)' })
  @ApiQuery({ name: 'hospitalId', required: false })
  @ApiQuery({ name: 'q', required: false })
  listAllRooms(
    @Req() req: Request & { user?: AuthUserContext },
    @Query('hospitalId') hospitalId?: string,
    @Query('q') q?: string,
  ) {
    return this.departmentChatService.listAllRooms(req.user!, hospitalId, q);
  }

  @Get('rooms/:departmentId/members')
  @Roles('HOSPITAL_ADMIN', 'SUPER_ADMIN')
  @HttpCode(200)
  @ApiParam({ name: 'departmentId' })
  listRoomMembers(
    @Req() req: Request & { user?: AuthUserContext },
    @Param('departmentId') departmentId: string,
  ) {
    return this.departmentChatService.listMembersForDepartment(departmentId, req.user!);
  }

  @Get('rooms/:departmentId/messages')
  @Roles('HOSPITAL_ADMIN', 'SUPER_ADMIN')
  @HttpCode(200)
  @ApiParam({ name: 'departmentId' })
  @ApiQuery({ name: 'cursor', required: false })
  listRoomMessages(
    @Req() req: Request & { user?: AuthUserContext },
    @Param('departmentId') departmentId: string,
    @Query('cursor') cursor?: string,
  ) {
    return this.departmentChatService.listRoomMessages(req.user!, departmentId, cursor);
  }

  @Post('rooms/:departmentId/messages')
  @Roles('HOSPITAL_ADMIN', 'SUPER_ADMIN')
  @HttpCode(201)
  @ApiParam({ name: 'departmentId' })
  postRoomMessage(
    @Req() req: Request & { user?: AuthUserContext },
    @Param('departmentId') departmentId: string,
    @Body() dto: CreateDepartmentChatMessageDto,
  ) {
    return this.departmentChatService.postRoomMessage(req.user!, departmentId, dto.body);
  }

  @Post('rooms/:departmentId/mark-read')
  @Roles('HOSPITAL_ADMIN', 'SUPER_ADMIN')
  @HttpCode(200)
  @ApiParam({ name: 'departmentId' })
  markRoomRead(
    @Req() req: Request & { user?: AuthUserContext },
    @Param('departmentId') departmentId: string,
  ) {
    return this.departmentChatService.markRoomRead(req.user!, departmentId);
  }
}
