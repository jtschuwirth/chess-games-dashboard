'use client'

import PageShell from '@/components/PageShell'
import TagGroupsPanel from '@/components/TagGroupsPanel'

export default function TagsPage() {
  return (
    <PageShell title="Tags" wide>
      {user => <TagGroupsPanel userId={user.uid} />}
    </PageShell>
  )
}
