/** @type {import('next').NextConfig} */
const nextConfig = {
  poweredByHeader: false,
  output: process.env.POLLFLOW_DOCKER === '1' ? 'standalone' : undefined,
  experimental: { cpus: 2 },
  async headers() {
    return [{ source: '/:path*', headers: [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
      { key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'; base-uri 'none'" },
    ] }]
  },
  // The app serves no images, so keep the image optimizer endpoint switched off.
  images: { unoptimized: true },
  // The separate login pages were merged into one.
  async redirects() {
    return [{ source: '/:role(student|faculty|hod)/login', destination: '/login', permanent: false }]
  },
}

module.exports = nextConfig
