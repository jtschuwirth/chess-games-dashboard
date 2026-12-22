'use client'

import { Suspense, useCallback, useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Button from '@/components/Button'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import StudyComposer from '@/components/StudyComposer'
import { EmptyState, Skeleton } from '@/components/ui/States'
import { getStudies } from '@/lib/firestore'
import type { StudyRecord } from '@/types/chess'

/** Reads every study, because the one that is open links to others and is linked from them. */
function StudyBody({ userId, studyId }: { userId: string; studyId: string }) {
  const [studies, setStudies] = useState<StudyRecord[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true

    getStudies(userId, { onFresh: fresh => live && setStudies(fresh) })
      .then(loaded => {
        if (!live) return
        setStudies(loaded)
        setError(null)
      })
      .catch(caught => {
        if (!live) return
        setError(errorText(caught, 'Could not load this study.'))
      })

    return () => {
      live = false
    }
  }, [userId, reload])

  const onReload = useCallback(() => setReload(count => count + 1), [])

  if (error && studies === null) return <LoadError message={error} onRetry={onReload} />
  if (studies === null) return <Skeleton rows={8} />

  if (!studies.some(entry => entry.id === studyId)) {
    return (
      <EmptyState title="This study is gone" action={<Button href="/studies">All studies</Button>}>
        It was deleted, or the link is wrong.
      </EmptyState>
    )
  }

  return <StudyComposer userId={userId} studyId={studyId} studies={studies} onReload={onReload} />
}

export default function StudyPage() {
  const params = useParams<{ id: string }>()

  return (
    <PageShell title="Study" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <StudyBody key={params.id} userId={user.uid} studyId={params.id} />
        </Suspense>
      )}
    </PageShell>
  )
}
