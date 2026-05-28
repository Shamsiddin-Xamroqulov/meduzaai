import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  HttpCode,
} from '@nestjs/common';
import { PriorityService } from './priority.service';
import { CreatePriorityDto } from './dto/create-priority.dto';
import { UpdatePriorityDto } from './dto/update-priority.dto';

import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiParam,
  ApiBody,
} from '@nestjs/swagger';

@ApiTags('Priorities')
@Controller('priorities')
export class PriorityController {
  constructor(private readonly priorityService: PriorityService) {}

  @Post()
  @HttpCode(201)
  @ApiOperation({ summary: 'Create priority' })
  @ApiBody({ type: CreatePriorityDto })
  @ApiResponse({ status: 201, description: 'Priority created successfully' })
  @ApiResponse({ status: 400, description: 'Validation error' })
  create(@Body() createPriorityDto: CreatePriorityDto) {
    return this.priorityService.create(createPriorityDto);
  }

  @Get()
  @HttpCode(200)
  @ApiOperation({ summary: 'Get all priorities' })
  @ApiResponse({ status: 200, description: 'List of priorities' })
  findAll() {
    return this.priorityService.findAll();
  }

  @Get(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get priority by ID' })
  @ApiParam({
    name: 'id',
    example: 1,
    description: 'Priority ID',
  })
  @ApiResponse({ status: 200, description: 'Priority found' })
  @ApiResponse({ status: 404, description: 'Priority not found' })
  findOne(@Param('id') id: string) {
    return this.priorityService.findOne(id);
  }

  @Patch(':id')
  @HttpCode(200)
  @ApiOperation({ summary: 'Update priority' })
  @ApiParam({
    name: 'id',
    example: 1,
    description: 'Priority ID',
  })
  @ApiBody({ type: UpdatePriorityDto })
  @ApiResponse({ status: 200, description: 'Priority updated successfully' })
  @ApiResponse({ status: 404, description: 'Priority not found' })
  update(
    @Param('id') id: string,
    @Body() updatePriorityDto: UpdatePriorityDto,
  ) {
    return this.priorityService.update(id, updatePriorityDto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete priority' })
  @ApiParam({
    name: 'id',
    example: 1,
    description: 'Priority ID',
  })
  @ApiResponse({ status: 204, description: 'Priority deleted successfully' })
  @ApiResponse({ status: 404, description: 'Priority not found' })
  remove(@Param('id') id: string) {
    return this.priorityService.remove(id);
  }
}