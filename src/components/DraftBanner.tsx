import { Notice } from '@/components/ui/States'
import { formatMoment } from '@/lib/days'

/**
 * The line a page shows when it opened on work this device had not saved: when it was
 * written, and the way back. `discard` says the page has a Discard beside Save; without
 * one, reloading is the way back. Six pages wrote this sentence six ways.
 */
export default function DraftBanner({
  at,
  what,
  discard = false,
}: {
  at: number
  what: string
  discard?: boolean
}) {
  return (
    <Notice tone="warn">
      Unsaved changes from {formatMoment(at)} were picked up from this device. Save them, or{' '}
      {discard ? 'discard' : 'reload the page'} to go back to the stored {what}.
    </Notice>
  )
}
