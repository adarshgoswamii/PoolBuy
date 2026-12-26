import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Only the public home page forwards. Leave deep links and local tests alone.
  if (pathname === '/' && request.nextUrl.hostname === 'poolbuy-six.vercel.app'
      && (request.method === 'GET' || request.method === 'HEAD')) {
    const origin = 'https://poolbuy-production.up.railway.app'
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 4500)
    try {
      const health = await fetch(origin + '/healthz', {
        cache: 'no-store', redirect: 'error', signal: controller.signal
      })
      if (health.ok && (await health.text()).trim() === 'ready') {
        const response = NextResponse.redirect(origin + '/', 307)
        response.headers.set('Cache-Control', 'private, no-store')
        return response
      }
    } catch {
      // Serve the built-in preview while the demo container wakes up.
    } finally {
      clearTimeout(timeout)
    }
    const preview = NextResponse.next()
    preview.headers.set('Cache-Control', 'private, no-store')
    return preview
  }

  // Let Next.js internal and static requests through
  if (
    pathname.startsWith('/_next') ||
    pathname.startsWith('/api') ||
    pathname.startsWith('/favicon.ico') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  // Protected route checking can verify Supabase cookies or authorization headers
  // For client-managed session state, our AuthContext additionally handles dynamic client-side role guards
  return NextResponse.next();
}

export const config = {
  matcher: ['/', '/admin/:path*', '/seller/:path*', '/buyer/:path*'],
};
