import { NextRequest, NextResponse } from 'next/server'

// A fresh nonce for each HTML response. APIs get a stricter static policy.
export function middleware(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
  const dev = process.env.NODE_ENV === 'development'
  const policy = [
    "default-src 'self'", "frame-ancestors 'none'", "object-src 'none'", "base-uri 'self'",
    "form-action 'self' https://accounts.google.com", "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    dev ? "connect-src 'self' ws: wss:" : "connect-src 'self'",
  ].join('; ')
  const headers = new Headers(request.headers)
  headers.set('Content-Security-Policy', policy)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set('Content-Security-Policy', policy)
  return response
}

export const config = { matcher: ['/((?!api/|_next/|favicon.ico).*)'] }
