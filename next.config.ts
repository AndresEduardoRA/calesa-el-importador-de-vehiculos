import { execSync } from 'child_process'
import type { NextConfig } from 'next'

const buildId =
  process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ||
  (() => {
    try {
      return execSync('git rev-parse --short HEAD').toString().trim()
    } catch {
      return 'local'
    }
  })()

const nextConfig: NextConfig = {
  env: {
    NEXT_PUBLIC_BUILD_ID: buildId,
  },
  async redirects() {
    return [
      {
        source: '/usuarios',
        destination: '/configuracion/equipo',
        permanent: true,
      },
    ]
  },
  async rewrites() {
    if (process.env.NODE_ENV !== 'production') {
      return {
        beforeFiles: [],
        afterFiles: [],
        fallback: [],
      }
    }

    return {
      beforeFiles: [
        {
          source: '/sw.js',
          destination: '/api/sw',
        },
      ],
      afterFiles: [],
      fallback: [],
    }
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co' },
      { protocol: 'https', hostname: '**' },
    ],
  },
  experimental: {
    serverActions: { bodySizeLimit: '2mb' },
  },
}

export default nextConfig
