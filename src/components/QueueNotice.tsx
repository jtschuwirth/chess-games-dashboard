import { useAnalysisQueue } from '@/components/AnalyseButton'
import Button from '@/components/Button'
import { Notice } from '@/components/ui/States'
import { stopAll } from '@/lib/analysis-queue'

/** What the engine is working through, on the pages that list games or the moves out of them. */
export default function QueueNotice() {
  const { active, waiting, failed } = useAnalysisQueue()
  const queued = (active ? 1 : 0) + waiting.length
  const failures = Object.values(failed)
  return (
    <>
      {queued > 0 && (
        <Notice
          tone="info"
          action={
            <Button kind="default" size="sm" onClick={stopAll}>
              Stop all
            </Button>
          }
        >
          Analysing {queued} game{queued === 1 ? '' : 's'}. You can carry on while it runs.
        </Notice>
      )}
      {failures.length > 0 && (
        <Notice tone="bad">
          {failures.length === 1 ? 'One game was' : `${failures.length} games were`} not analysed. {failures[0]}
        </Notice>
      )}
    </>
  )
}
