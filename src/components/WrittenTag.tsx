import Tag from '@/components/ui/Tag'
import { howWritten } from '@/lib/review'

/** How much is written on a folded move: blue when it is all there, what is missing on hover. */
export default function WrittenTag({
  answers,
  tags,
  rows,
}: {
  answers: Parameters<typeof howWritten>[0]
  tags: string[]
  rows: { input: string }[]
}) {
  const { label, full, missing } = howWritten(answers, {
    tags: tags.length > 0,
    line: rows.some(row => row.input.trim().length > 0),
  })
  return (
    <Tag tone={full ? 'you' : 'neutral'} title={full ? undefined : `Not answered: ${missing.join(' ')}`}>
      {label}
    </Tag>
  )
}
