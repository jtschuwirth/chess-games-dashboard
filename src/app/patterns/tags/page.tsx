'use client'

import PageShell from '@/components/PageShell'
import TagVocabularyEditor, { type VocabularySource } from '@/components/TagVocabularyEditor'
import {
  getPatternTags,
  getPatterns,
  removePatternTagEverywhere,
  savePatternTags,
} from '@/lib/firestore'
import type { PatternRecord } from '@/types/chess'

const SOURCE: VocabularySource<PatternRecord> = {
  load: userId => Promise.all([getPatternTags(userId), getPatterns(userId, { fresh: true })]),
  loadItems: userId => getPatterns(userId, { fresh: true }),
  save: savePatternTags,
  removeEverywhere: removePatternTagEverywhere,
}

/**
 * The words a pattern can be filed under — what `kind` and `motif` were, as a list you
 * keep. A fork that is also a mate, or an endgame idea that is also a strategy, carries
 * both words rather than picking one of five kinds chosen before anything was written.
 */
export default function PatternTagsPage() {
  return (
    <PageShell title="Pattern tags" tab="Tags" wide>
      {user => (
        <TagVocabularyEditor
          panel="patterntags"
          userId={user.uid}
          source={SOURCE}
          noun={['pattern', 'patterns']}
          back={{ href: '/patterns', label: 'All patterns', text: 'back to the patterns' }}
          intro="What a pattern can be about. These are the tags the pattern form offers and the finder narrows by — rename one and it is renamed on every pattern already carrying it."
          empty="Nothing yet. Write the first word below — tactics, mate, fork, rook endgame, whatever you file your ideas under."
          placeholder="tactics, mate, fork, rook endgame"
          unfiledHint="These are on patterns but not in the list. Adopt the ones worth keeping."
        />
      )}
    </PageShell>
  )
}
