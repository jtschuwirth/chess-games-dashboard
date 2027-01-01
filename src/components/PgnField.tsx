import { useId } from 'react'
import { LINK, TEXTAREA } from '@/components/ui'

/** A PGN, pasted or read out of a file into the same box. */
export default function PgnField({
  value,
  onChange,
  hint,
  ...box
}: {
  value: string
  onChange: (pgn: string) => void
  hint: string
  rows: number
  placeholder: string
  'data-autofocus'?: boolean
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          PGN
        </label>
        <label className={`${LINK} cursor-pointer has-focus-visible:outline-2`}>
          Choose a file
          <input
            type="file"
            accept=".pgn,text/plain"
            className="sr-only"
            onChange={async event => {
              const input = event.target
              const file = input.files?.[0]
              if (file) onChange(await file.text())
              // cleared, so choosing the same file again reads it again
              input.value = ''
            }}
          />
        </label>
      </div>
      <textarea
        {...box}
        id={id}
        value={value}
        onChange={event => onChange(event.target.value)}
        className={TEXTAREA}
      />
      <span className="text-sm text-ink-3">{hint}</span>
    </div>
  )
}
