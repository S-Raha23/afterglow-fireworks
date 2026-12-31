import type { Metadata, Viewport } from 'next'
import { Instrument_Sans, Instrument_Serif } from 'next/font/google'
import './globals.css'

const serif = Instrument_Serif({ weight: '400', subsets: ['latin'], variable: '--serif', display: 'swap' })
const sans = Instrument_Sans({ subsets: ['latin'], variable: '--sans', display: 'swap' })

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000'
const title = 'Afterglow: every firework, one photo'
const description = 'Drop in a fireworks video. Get one photo of the whole show, made from real light. Touch a firework and it explodes again.'

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title, description,
  openGraph: { title, description, type: 'website', images: [{ url: '/sample/wide-og.jpg', width: 1200, height: 630 }] },
  twitter: { card: 'summary_large_image' },
}
export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#05060F', viewportFit: 'cover' }

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${serif.variable} ${sans.variable}`}>
      <body>{children}</body>
    </html>
  )
}
