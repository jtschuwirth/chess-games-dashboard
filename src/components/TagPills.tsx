import { orderedStudyTags, studyTagName, studyTagPill, type StudyTag } from '@/lib/study-tags'

/**
 * A row's tags as small pills, in the vocabulary's order and colours — for a list that
 * names something filed under tags without being the place to narrow by them.
 */
export default function TagPills({
  tags,
  vocabulary,
  max,
}: {
  tags: string[]
  vocabulary: StudyTag[]
  /** Past this many, the rest are a `+n`. */
  max?: number
}) {
  const ordered = orderedStudyTags(tags, vocabulary)
  const shown = max === undefined ? ordered : ordered.slice(0, max)
  const rest = ordered.length - shown.length
  if (ordered.length === 0) return null

  return (
    <span className="shrink-0 flex items-center gap-1">
      {shown.map(tag => (
        <span
          key={tag}
          className={`text-[10px] px-1.5 py-px rounded-full border ${studyTagPill(tag, vocabulary)}`}
        >
          {studyTagName(tag, vocabulary)}
        </span>
      ))}
      {rest > 0 && <span className="text-[10px] text-zinc-600">+{rest}</span>}
    </span>
  )
}
