'use client'

import { useRouter } from 'next/navigation'
import Tabs from '@/components/ui/Tabs'

const TABS = [
  { value: '/openings', label: 'Saved lines' },
  { value: '/openings/repertoire', label: 'Repertoire' },
] as const

/** The two halves of Openings: the lines your games are counted under, and the moves you have prepared. */
export default function OpeningsTabs({ value }: { value: (typeof TABS)[number]['value'] }) {
  const router = useRouter()
  return <Tabs label="Openings" tabs={[...TABS]} value={value} onChange={href => router.push(href)} />
}
