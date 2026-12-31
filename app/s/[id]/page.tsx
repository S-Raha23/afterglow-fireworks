import { cache } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import Shared from '@/components/Shared'
import { findSky } from '@/lib/server'

export const dynamic = 'force-dynamic'
const find = cache(findSky)

export async function generateMetadata(props: PageProps<'/s/[id]'>): Promise<Metadata> {
  const { id } = await props.params
  const sky = await find(id).catch(() => null)
  const title = sky ? 'Fireworks from one video, in one photo. Touch it.' : 'This sky has faded'
  const description = 'Touch a firework and it explodes again.'
  const images = sky ? [{ url: sky.url.replace(/\.sky$/, '.jpg'), width: 1200, height: 630, alt: 'A night sky full of fireworks' }] : []
  return { title, description, robots: { index: false, follow: false }, openGraph: { title, description, type: 'website', images }, twitter: { card: 'summary_large_image', title, description, images: images.map((i) => i.url) } }
}

export default async function Page(props: PageProps<'/s/[id]'>) {
  const { id } = await props.params
  let sky: { url: string } | null = null, down = false
  try { sky = await find(id) } catch { down = true }
  if (!sky && !down) notFound()
  return <Shared id={id} url={sky?.url ?? null} down={down} />
}
