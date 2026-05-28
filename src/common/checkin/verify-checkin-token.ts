import { BadRequestException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';

const MAX_AGE_MS = 30 * 60 * 1000;

function getCheckinSecret(): string {
  const secret =
    process.env.CHECKIN_TOKEN_SECRET ?? process.env.ACCESS_TOKEN_KEY;
  if (!secret?.trim()) {
    throw new BadRequestException(
      'Server check-in token secret is not configured',
    );
  }
  return secret;
}

/**
 * Validates HMAC format check-in tokens issues for public check-in flows.
 * Used by ai-intake and checkin controllers when token is supplied.
 */
export function verifyCheckinToken(token: string | undefined, doctorId: string) {
  if (!token) {
    throw new BadRequestException('checkinToken is required');
  }
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new BadRequestException('Invalid check-in token format');
  }
  const [tokenDoctorId, issuedAtRaw, tokenSignature] = parts;
  if (tokenDoctorId !== doctorId) {
    throw new BadRequestException('Token doctor mismatch');
  }
  const issuedAt = Number(issuedAtRaw);
  if (!Number.isFinite(issuedAt)) {
    throw new BadRequestException('Invalid check-in token timestamp');
  }
  if (Date.now() - issuedAt > MAX_AGE_MS) {
    throw new BadRequestException('Check-in token expired');
  }

  const payload = `${tokenDoctorId}.${issuedAtRaw}`;
  const expectedSignature = createHmac('sha256', getCheckinSecret())
    .update(payload)
    .digest('hex');
  const provided = Buffer.from(tokenSignature, 'hex');
  const expected = Buffer.from(expectedSignature, 'hex');
  if (
    provided.length !== expected.length ||
    !timingSafeEqual(provided, expected)
  ) {
    throw new BadRequestException('Invalid check-in token signature');
  }
}
