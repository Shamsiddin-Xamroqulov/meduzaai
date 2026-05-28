import type { Request } from 'express';

function pickHeader(value: string | string[] | undefined): string | null {
  if (value == null) return null;
  const first = Array.isArray(value) ? value[0] : value;
  const trimmed = String(first).split(',')[0]?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

/** Normalizes IPv4-mapped and loopback forms; returns null for empty/unknown placeholders. */
export function normalizeClientIp(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s || /^unknown$/i.test(s)) return null;
  if (s.startsWith('::ffff:')) s = s.slice(7);
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  if (s === '::1') return '127.0.0.1';
  return s;
}

function isWeakClientIp(ip: string): boolean {
  if (ip === 'unknown') return true;
  if (ip === '127.0.0.1' || ip === 'localhost') return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  return false;
}

function resolveFromProxyHeaders(req: Request): string {
  const candidates = [
    pickHeader(req.headers['cf-connecting-ip']),
    pickHeader(req.headers['x-forwarded-for']),
    pickHeader(req.headers['x-real-ip']),
    typeof req.ip === 'string' ? req.ip : null,
    req.socket?.remoteAddress ?? null,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeClientIp(candidate);
    if (normalized) return normalized;
  }
  return 'unknown';
}

/**
 * Resolves client IP: proxy headers first, then optional `X-Client-Public-Ip`
 * from frontend (ipify) when server only sees localhost behind nginx/dev proxy.
 * User-Agent cannot contain an IP address.
 */
export function resolveClientIp(req: Request): string {
  const fromProxy = resolveFromProxyHeaders(req);
  if (!isWeakClientIp(fromProxy)) return fromProxy.slice(0, 100);

  const hint = normalizeClientIp(pickHeader(req.headers['x-client-public-ip']));
  if (hint && !isWeakClientIp(hint)) return hint.slice(0, 100);

  if (fromProxy !== 'unknown') return fromProxy.slice(0, 100);
  return hint?.slice(0, 100) ?? 'unknown';
}
