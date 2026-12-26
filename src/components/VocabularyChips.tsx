import Link from 'next/link'
import Chip from '@/components/Chip'
import { LINK } from '@/components/ui'
import { orderedStudyTags, readTags, studyTagName, type StudyTag } from '@/lib/study-tags'
import type { TagKind } from '@/lib/tags'

/**
 * Picks from a vocabulary you keep in Settings, in its own order, plus any word this thing
 * already carries that the list no longer offers, so that it can be taken off.
 */
export default function VocabularyChips({
  tags,
  vocabulary,
  kind,
  onChange,
}: {
  tags: string[]
  vocabulary: StudyTag[]
  /** Which list it is, for the link to edit it. */
  kind: Exclude<TagKind, 'mistakes'>
  onChange: (tags: string[]) => void
}) {
  return (
    <div className="flex gap-1.5 flex-wrap items-center">
      {orderedStudyTags([...new Set([...vocabulary.map(tag => tag.id), ...tags])], vocabulary).map(id => (
        <Chip
          key={id}
          active={tags.includes(id)}
          title={vocabulary.some(tag => tag.id === id) ? undefined : 'No longer in your tags'}
          onClick={() => onChange(tags.includes(id) ? tags.filter(tag => tag !== id) : readTags([...tags, id]))}
        >
          {studyTagName(id, vocabulary)}
        </Chip>
      ))}
      <Link href={`/settings?tab=tags&kind=${kind}`} target="_blank" className={`${LINK} ml-1`}>
        {vocabulary.length === 0 ? 'Add tags' : 'Manage tags'}
      </Link>
    </div>
  )
}
