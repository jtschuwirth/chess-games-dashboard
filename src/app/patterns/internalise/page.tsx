import { redirect } from 'next/navigation'
import { movedToPractice } from '@/lib/training'

/** Where this drill used to be, before Practice held every kind of training. */
export default async function InternalisePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  redirect(movedToPractice('internalise', await searchParams))
}
