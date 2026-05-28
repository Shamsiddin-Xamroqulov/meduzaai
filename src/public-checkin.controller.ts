import { Controller, Get, Param, Redirect } from '@nestjs/common';
import { getCheckinPublicBaseUrl } from './common/checkin/build-doctor-checkin-url';

@Controller()
export class PublicCheckinController {
  @Get('h/:hospitalId/:departmentSlug/d/:doctorId')
  @Redirect(undefined, 302)
  redirectToFrontendCheckin(
    @Param('hospitalId') hospitalId: string,
    @Param('departmentSlug') departmentSlug: string,
    @Param('doctorId') doctorId: string,
  ) {
    const frontendBase = getCheckinPublicBaseUrl();
    const target = `${frontendBase}/h/${encodeURIComponent(
      hospitalId,
    )}/${encodeURIComponent(departmentSlug)}/d/${encodeURIComponent(doctorId)}`;
    return { url: target };
  }
}
