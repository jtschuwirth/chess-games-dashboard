'use client'

import PageShell from '@/components/PageShell'
import TagVocabularyEditor, { type VocabularySource } from '@/components/TagVocabularyEditor'
import { getStudies, getStudyTags, removeStudyTagEverywhere, saveStudyTags } from '@/lib/firestore'
import type { StudyRecord } from '@/types/chess'

const SOURCE: VocabularySource<StudyRecord> = {
  load: userId => Promise.all([getStudyTags(userId), getStudies(userId)]),
  loadItems: userId => getStudies(userId),
  save: saveStudyTags,
  removeEverywhere: removeStudyTagEverywhere,
}

/**
 * The words a study can be filed under, as a list you maintain.
 *
 * The same screen the section templates are, asking the other half of the question: a
 * template says what a study is *made of*, a tag says what it is *about*. Both reads are
 * fresh — a vocabulary written on one device and read on another is the plans lesson.
 */
export default function StudyTagsPage() {
  return (
    <PageShell title="Study tags" tab="Tags" wide>
      {user => (
        <TagVocabularyEditor
          panel="studytags"
          userId={user.uid}
          source={SOURCE}
          noun={['study', 'studies']}
          back={{ href: '/studies', label: 'All studies', text: 'back to the studies' }}
          intro="What a study can be about. These are the tags the study form offers and the finder narrows by — rename one and it is renamed on every study already carrying it."
          empty="Nothing yet. There is no list the app shipped with — what your studies are about is yours — so write the first word below, or adopt one already on a study."
          placeholder="isolani, repertoire, rook endgame"
          unfiledHint={
            <>
              These are on studies but not in the list. Adopt the ones worth keeping; remove a
              study&rsquo;s own tag on the study to be rid of the rest.
            </>
          }
        />
      )}
    </PageShell>
  )
}
