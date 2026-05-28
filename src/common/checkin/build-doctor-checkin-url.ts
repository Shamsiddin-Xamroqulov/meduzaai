/**
 * Public check-in / doctor QR link base URL (no trailing slash).
 * Set CHECKIN_PUBLIC_BASE_URL in .env (e.g. https://meduzaai.uz).
 * Falls back to FRONTEND_BASE_URL, then http://localhost:3000 for local dev.
 */
export function getCheckinPublicBaseUrl(): string {
  const fromEnv =
    process.env.CHECKIN_PUBLIC_BASE_URL?.trim() ||
    process.env.FRONTEND_BASE_URL?.trim();
  return (fromEnv || 'http://localhost:3000').replace(/\/$/, '');
}

/** Absolute URL: `{base}/h/{hospitalId}/{department}/d/{doctorId}` */
export function buildDoctorCheckinUrl(
  hospitalId: string,
  departmentName: string,
  doctorId: string,
): string {
  const base = getCheckinPublicBaseUrl();
  const departmentSlug = departmentName.trim().toLowerCase();
  return `${base}/h/${encodeURIComponent(hospitalId)}/${encodeURIComponent(departmentSlug)}/d/${encodeURIComponent(doctorId)}`;
}
