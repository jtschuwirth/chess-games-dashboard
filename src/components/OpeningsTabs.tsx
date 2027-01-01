'use client'

import { useRouter } from 'next/navigation'
import Tabs from '@/components/ui/Tabs'

const TABS = [
  { value: '/openings', label: 'Saved lines' },
  { value: '/openings/repertoire', label: 'Repertoire' },
  { value: '/openings/mistakes', label: 'Opening mistakes' },
] as const

/** Openings: the lines your games are counted under, the moves you have prepared, and where your games left them. */
export default function OpeningsTabs({ value }: { value: (typeof TABS)[number]['value'] }) {
  const router = useRouter()
  return <Tabs label="Openings" tabs={[...TABS]} value={value} onChange={href => router.push(href)} />
}
