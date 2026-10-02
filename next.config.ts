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
  // `next dev` toma un candado en `<distDir>/lock`: dos servidores sobre el mismo
  // directorio no conviven. El arnés e2e (`playwright.config.ts`) levanta el
  // suyo con su propio `NEXT_DIST_DIR` para no compartir carpeta ni puerto con
  // el `pnpm dev` de quien esté trabajando. Sin la variable, todo igual que antes.
  distDir: process.env.NEXT_DIST_DIR || '.next',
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
