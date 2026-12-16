import { createHash, timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('authorization');
  const match = authHeader?.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  return token ? token : null;
}

export function requireAdminToken(request: Request): NextResponse | null {
  const configuredToken = process.env.ADMIN_TOKEN;
  if (!configuredToken || configuredToken.trim() === '') {
    return NextResponse.json(
      { error: 'Server misconfigured: ADMIN_TOKEN is not set' },
      { status: 500 },
    );
  }

  const providedToken = request.headers.get('x-admin-token');
  if (!providedToken) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const expectedDigest = createHash('sha256').update(configuredToken).digest();
  const actualDigest = createHash('sha256').update(providedToken).digest();

  if (!timingSafeEqual(expectedDigest, actualDigest)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return null;
}
