import {
  Controller,
  Post,
  Body,
  Res,
  HttpCode,
  Req,
  Get,
  UseGuards,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { type Request, type Response } from 'express';

import { ApiTags, ApiOperation, ApiBody, ApiResponse } from '@nestjs/swagger';
import { ChangePasswordDto } from './dto/change-password.dto';
import { JwtAuthGuard } from '../../common/auth/jwt-auth.guard';
import type { AuthUserContext } from '../../common/auth/auth-user-context';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('/login')
  @ApiOperation({ summary: 'User login (admin or doctor)' })
  @ApiBody({ type: LoginDto })
  @ApiResponse({ status: 200, description: 'Login successful, returns tokens' })
  @ApiResponse({ status: 404, description: 'User not found' })
  @ApiResponse({ status: 401, description: 'Invalid password' })
  @HttpCode(200)
  login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
    @Req() req: Request,
  ) {
    return this.authService.login(dto, res, req);
  }

  @Post('/refresh')
  @ApiOperation({ summary: 'Refresh access token via cookie' })
  @ApiResponse({ status: 200, description: 'Token refreshed' })
  @ApiResponse({ status: 401, description: 'Invalid refresh token' })
  @HttpCode(200)
  refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.authService.refresh(req.cookies?.refresh_token, res);
  }

  @Get('/me')
  @ApiOperation({ summary: 'Get current authenticated profile' })
  @ApiResponse({ status: 200, description: 'Current user profile' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @HttpCode(200)
  me(@Req() req: Request) {
    const bearerToken = req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : undefined;
    return this.authService.me(
      req.cookies?.refresh_token,
      req.cookies?.access_token,
      bearerToken,
    );
  }

  @Get('/login-history')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'So‘nggi muvaffaqiyatli kirishlar (audit LOGIN yozuvlari)',
  })
  @ApiResponse({ status: 200, description: 'Kirish tarixi' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @HttpCode(200)
  loginHistory(@Req() req: Request & { user?: AuthUserContext }) {
    if (!req.user) throw new UnauthorizedException();
    return this.authService.getLoginHistory(req.user.userId, req);
  }

  @Post('/change-password')
  @ApiOperation({ summary: 'Change current user password' })
  @ApiBody({ type: ChangePasswordDto })
  @ApiResponse({ status: 200, description: 'Password changed successfully' })
  @ApiResponse({ status: 400, description: 'Validation failed' })
  @ApiResponse({ status: 401, description: 'Unauthorized or wrong old password' })
  @HttpCode(200)
  changePassword(@Req() req: Request, @Body() dto: ChangePasswordDto) {
    return this.authService.changePassword(req.cookies?.refresh_token, dto, req);
  }

  @Post('/logout')
  @ApiOperation({ summary: 'Logout current user' })
  @ApiResponse({ status: 200, description: 'Logged out successfully' })
  @HttpCode(200)
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.authService.logout(
      req.cookies?.refresh_token,
      req.cookies?.access_token,
      res,
      req,
    );
  }
}
