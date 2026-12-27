import { NextResponse, type NextRequest } from 'next/server';

// Keep previews and local development separate from public storefront aliases.
export function middleware(request: NextRequest) {
  const { pathname, hostname } = request.nextUrl;
  if (!['poolbuy-six.vercel.app', 'poolbuy-v5tv.vercel.app'].includes(hostname)
      || !['GET', 'HEAD'].includes(request.method)) return NextResponse.next();

  const destination = new URL('https://poolbuy-production.up.railway.app/');
  // Never copy arbitrary query parameters or demo account state across origins.
  if (/^\/source\/?$/.test(pathname)) destination.searchParams.set('sourcing', '1');
  const response = NextResponse.redirect(destination, 307);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = { matcher: ['/', '/source/:path*'] };
