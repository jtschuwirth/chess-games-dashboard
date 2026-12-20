'use client'

import { Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import PageShell, { Spinner } from '@/components/PageShell'
import TagGroupsPanel from '@/components/TagGroupsPanel'
import { Segmented } from '@/components/FilterPanel'
import { TAG_SOURCES } from '@/lib/tag-sources'
import { TAG_KINDS, isTagKind, type TagKind } from '@/lib/tags'

/**
 * Every tag vocabulary, a tab each: the words mistakes, studies, patterns and saved
 * openings are filed under. They are one shape — groups of tags, each an id that holds
 * still and a name that does not — so they are kept on one screen, and a section's own
 * "edit the tags" link opens its tab here.
 */
function TagsBody({ userId }: { userId: string }) {
  const params = useSearchParams()
  const router = useRouter()
  const raw = params.get('tab')
  const tab: TagKind = isTagKind(raw) ? raw : 'mistakes'

  return (
    <>
      <Segmented
        label="Which tags"
        options={(Object.keys(TAG_KINDS) as TagKind[]).map(kind => ({
          value: kind,
          label: TAG_KINDS[kind].label,
        }))}
        value={tab}
        onChange={next => router.replace(`/tags?tab=${next}`)}
      />
      {/* keyed, so a tab's draft never carries into the next one */}
      <TagGroupsPanel key={tab} userId={userId} source={TAG_SOURCES[tab]} />
    </>
  )
}

export default function TagsPage() {
  return (
    <PageShell title="Tags" wide>
      {user => (
        <Suspense
          fallback={
            <div className="py-16 flex justify-center">
              <Spinner size="w-6 h-6" />
            </div>
          }
        >
          <TagsBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
