import type { NextConfig } from 'next'

const IMMUTABLE_CACHE_HEADER = [
  {
    key: 'Cache-Control',
    value: 'public, max-age=31536000, immutable',
  },
]

const nextConfig: NextConfig = {
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  experimental: {
    optimizePackageImports: ['three', 'viem', 'wagmi', 'lucide-react'],
  },
  async headers() {
    return [
      { source: '/models/:path*', headers: IMMUTABLE_CACHE_HEADER },
      {
        source: '/models/:path*.json',
        headers: [{ key: 'Cache-Control', value: 'no-cache, must-revalidate' }],
      },
      { source: '/vfx/:path*', headers: IMMUTABLE_CACHE_HEADER },
      { source: '/audio/:path*', headers: IMMUTABLE_CACHE_HEADER },
      { source: '/stud-ui/:path*', headers: IMMUTABLE_CACHE_HEADER },
    ]
  },
}

export default nextConfig
