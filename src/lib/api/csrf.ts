import { SESSION_COOKIE_NAME, parseCookiesFromHeader } from '@/lib/auth/session';
import { ForbiddenError } from '@/lib/db/errors';

const UNSAFE_METHODS = new Set(['POST', 'PATCH', 'PUT', 'DELETE']);

function getExpectedHost(req: Request): string {
  if (process.env.VERCEL === '1') {
    const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
    if (forwardedHost) return forwardedHost;
  }
  const hostHeader = req.headers.get('host')?.trim().toLowerCase();
  if (hostHeader) return hostHeader;
  try {
    return new URL(req.url).host.toLowerCase();
  } catch {
    return '';
  }
}

/**
 * Verifies same-origin guarantees on state-changing HTTP requests (POST/PATCH/PUT/DELETE)
 * using Fetch Metadata (`Sec-Fetch-Site`), `Origin`, and `Referer` against `Host`.
 */
export function enforceCsrfOrigin(req: Request): void {
  if (!UNSAFE_METHODS.has(req.method.toUpperCase())) {
    return;
  }

  const secFetchSite = req.headers.get('sec-fetch-site')?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    throw new ForbiddenError('Cross-site request blocked.');
  }

  const expectedHost = getExpectedHost(req);
  const origin = req.headers.get('origin')?.trim();
  const referer = req.headers.get('referer')?.trim();

  if (origin) {
    if (origin === 'null') {
      throw new ForbiddenError('Invalid request origin.');
    }
    let originUrl: URL;
    try {
      originUrl = new URL(origin);
    } catch {
      throw new ForbiddenError('Invalid request origin.');
    }
    if (originUrl.protocol !== 'http:' && originUrl.protocol !== 'https:') {
      throw new ForbiddenError('Invalid request origin protocol.');
    }
    if (!expectedHost || originUrl.host.toLowerCase() !== expectedHost) {
      throw new ForbiddenError('Cross-origin request blocked.');
    }
    const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
    if (process.env.NODE_ENV === 'production' && forwardedProto === 'https' && originUrl.protocol !== 'https:') {
      throw new ForbiddenError('HTTPS origin required.');
    }
    return;
  }

  if (referer) {
    let refererUrl: URL;
    try {
      refererUrl = new URL(referer);
    } catch {
      throw new ForbiddenError('Invalid request referer.');
    }
    if (!expectedHost || refererUrl.host.toLowerCase() !== expectedHost) {
      throw new ForbiddenError('Cross-origin referer blocked.');
    }
    return;
  }

  // Cookie-authenticated state-changing requests must carry Origin or Referer
  const cookies = parseCookiesFromHeader(req.headers.get('cookie'));
  if (cookies[SESSION_COOKIE_NAME] && secFetchSite !== 'same-origin') {
    throw new ForbiddenError('Origin verification required for authenticated requests.');
  }
}
