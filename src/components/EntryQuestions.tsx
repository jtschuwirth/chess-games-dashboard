'use client'
import { TEXTAREA as FIELD } from '@/components/ui'
import { Label } from '@/components/Label'


/**
 * The three written questions of a write-up, as the game view, the drill and the
 * mistakes dialog all ask them: one component, so the wording, the boxes and their
 * sizes cannot drift between the screens. Each box grows by dragging its corner.
 */
export default function EntryQuestions({
  intent,
  cause,
  signal,
  onChange,
}: {
  intent: string
  cause: string
  signal: string
  onChange: (changes: { intent?: string; cause?: string; signal?: string }) => void
}) {
  return (
    <div className="grid gap-x-6 gap-y-4 @2xl:grid-cols-2 items-start">
      <label className="flex flex-col gap-1.5">
        <Label>Why did I play it?</Label>
        <textarea
          value={intent}
          onChange={event => onChange({ intent: event.target.value })}
          rows={2}
          placeholder="I thought it won the b2 pawn and I could get back in time"
          className={FIELD}
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <Label>Why is it a mistake?</Label>
        <textarea
          value={cause}
          onChange={event => onChange({ cause: event.target.value })}
          rows={2}
          placeholder="It drops the h-pawn and opens a file at my king"
          className={FIELD}
        />
      </label>

      <label className="flex flex-col gap-1.5">
        <Label>What could I have seen or worked out?</Label>
        <textarea
          value={signal}
          onChange={event => onChange({ signal: event.target.value })}
          rows={2}
          placeholder="Their rook was already on the open file, so any pawn move there needed a check"
          className={FIELD}
        />
      </label>
    </div>
  )
}
