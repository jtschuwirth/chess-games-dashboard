import { redirect } from 'next/navigation'

/** Where the tags used to be kept: `/tags?tab=patterns` still opens the patterns' list. */
export default async function TagsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { tab } = await searchParams
  redirect(typeof tab === 'string' ? `/settings?tab=tags&kind=${encodeURIComponent(tab)}` : '/settings?tab=tags')
}
