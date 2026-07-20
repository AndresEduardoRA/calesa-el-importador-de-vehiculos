import type { Metadata } from 'next'
import { Outfit, IBM_Plex_Mono } from 'next/font/google'
import './globals.css'
import { Toaster } from 'sonner'
import UpdateBanner from '@/components/layout/UpdateBanner'

const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
  display: 'swap',
})

const mono = IBM_Plex_Mono({
  subsets: ['latin'],
  variable: '--font-mono',
  display: 'swap',
  weight: '400',
})

export const metadata: Metadata = {
  title: 'Importadora · CRM',
  description:
    'Gestión de inventario, leads, cotizaciones y pagos para importación de vehículos.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'CRM',
  },
  other: {
    'mobile-web-app-capable': 'yes',
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="es" className={`${outfit.variable} ${mono.variable}`}>
      <body>
        {process.env.NEXT_PUBLIC_ENABLE_SW === 'true' && <UpdateBanner />}
        {children}
        <Toaster richColors position="bottom-right" />
      </body>
    </html>
  )
}
