'use client'

const FIELD =
  'w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600 resize-y'

/** A question's heading, the one shape every part of a write-up is labelled in. */
export function EntryLabel({ children }: { children: React.ReactNode }) {
  return <span className="text-xs font-medium text-zinc-300">{children}</span>
}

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
  afterCause,
}: {
  intent: string
  cause: string
  signal: string
  onChange: (changes: { intent?: string; cause?: string; signal?: string }) => void
  /** Whatever belongs under the cause — the game view's refutation walk. */
  afterCause?: React.ReactNode
}) {
  return (
    <>
      <label className="flex flex-col gap-1.5">
        <EntryLabel>Why did I play it?</EntryLabel>
        <textarea
          value={intent}
          onChange={event => onChange({ intent: event.target.value })}
          rows={3}
          placeholder="I thought it won the b2 pawn and I could get back in time…"
          className={FIELD}
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <label className="flex flex-col gap-1.5">
          <EntryLabel>Why is it a mistake?</EntryLabel>
          <textarea
            value={cause}
            onChange={event => onChange({ cause: event.target.value })}
            rows={3}
            placeholder="It drops the h-pawn and opens a file at my king…"
            className={FIELD}
          />
        </label>
        {afterCause}
      </div>

      <label className="flex flex-col gap-1.5">
        <EntryLabel>What could I have seen or worked out?</EntryLabel>
        <textarea
          value={signal}
          onChange={event => onChange({ signal: event.target.value })}
          rows={3}
          placeholder="Their rook was already on the open file, so any pawn move there needed a check…"
          className={FIELD}
        />
      </label>
    </>
  )
}
