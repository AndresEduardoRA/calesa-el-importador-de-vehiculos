import type { Metadata } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'
import { Toaster } from 'sonner'
import { NuqsAdapter } from 'nuqs/adapters/next/app'
import UpdateBanner from '@/components/layout/UpdateBanner'
import { ThemeProvider } from '@/components/layout/theme-provider'

// Aplica la clase `dark` ANTES del primer paint, para que recargar no muestre un
// flash del tema equivocado. Es la única inicialización del tema: el resto
// (leer/escribir) vive en ThemeProvider, así que no depende de que el toggle
// esté montado.
const THEME_SCRIPT = `(function(){try{var s=localStorage.getItem('theme');var d=s?s==='dark':window.matchMedia('(prefers-color-scheme:dark)').matches;document.documentElement.classList.toggle('dark',d)}catch(e){}})()`

const geistSans = Geist({
  subsets: ['latin'],
  variable: '--font-geist-sans',
  display: 'swap',
})

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
  display: 'swap',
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
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>
          {/* nuqs: adaptador de App Router para el estado de filtros en la URL. */}
          <NuqsAdapter>
            {process.env.NEXT_PUBLIC_ENABLE_SW === 'true' && <UpdateBanner />}
            {children}
            <Toaster richColors position="bottom-right" />
          </NuqsAdapter>
        </ThemeProvider>
      </body>
    </html>
  )
}
