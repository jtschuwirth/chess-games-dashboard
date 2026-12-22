import Tag from '@/components/ui/Tag'
import { STUDY_TAG_SWATCH, orderedStudyTags, studyTagName, type StudyTag } from '@/lib/study-tags'

/**
 * What something is filed under, in the vocabulary's order. A tag's own colour is a dot.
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

  return (
    <>
      {shown.map(id => {
        const color = vocabulary.find(tag => tag.id === id)?.color
        return (
          <Tag key={id} dot={color && color !== 'zinc' ? STUDY_TAG_SWATCH[color] : undefined}>
            {studyTagName(id, vocabulary)}
          </Tag>
        )
      })}
      {rest > 0 && <span className="text-xs text-ink-3">+{rest}</span>}
    </>
  )
}
