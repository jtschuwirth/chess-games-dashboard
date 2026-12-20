import Link from 'next/link'
import { familyValue } from '@/lib/opening'
import type { OpeningLine } from '@/types/chess'

const PILL =
  'text-xs px-2 py-0.5 rounded-full border border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-300'

/**
 * The family a line belongs to. A link to the dashboard narrowed to it where it can be
 * one — not inside another link, which is the openings list's row.
 */
export default function FamilyPill({ line, link = false }: { line: OpeningLine; link?: boolean }) {
  const value = familyValue(line)
  if (!value) return null
  const title = `Family: ${line.family}`
  return link ? (
    <Link
      href={`/dashboard?opening=${encodeURIComponent(value)}`}
      title={`${title} — its games on the dashboard`}
      className={`${PILL} hover:border-fuchsia-400/60 transition-colors`}
    >
      {line.family}
    </Link>
  ) : (
    <span title={title} className={PILL}>
      {line.family}
    </span>
  )
}
