import Button from '@/components/Button'
import { Field } from '@/components/Label'
import { INPUT } from '@/components/ui'
import type { PlanReference } from '@/types/chess'

/** One book or link being written: its name, a word on it, and its address. */
export default function ReferenceFields({
  value,
  noteLabel,
  notePlaceholder,
  onChange,
  onRemove,
}: {
  value: PlanReference
  noteLabel: string
  notePlaceholder: string
  onChange: (value: PlanReference) => void
  onRemove: () => void
}) {
  return (
    <fieldset className="flex flex-col gap-2 border-t border-line pt-3">
      <div className="flex items-end gap-2">
        <Field label="Book or reference" className="flex-1">
          <input
            value={value.title}
            onChange={event => onChange({ ...value, title: event.target.value })}
            placeholder="Silman's Complete Endgame Course"
            className={INPUT}
          />
        </Field>
        <Button
          kind="quiet"
          icon="trash"
          title="Remove this reference"
          aria-label="Remove this reference"
          onClick={onRemove}
        />
      </div>
      <div className="grid sm:grid-cols-2 gap-2">
        <Field label={noteLabel}>
          <input
            value={value.note ?? ''}
            onChange={event => onChange({ ...value, note: event.target.value })}
            placeholder={notePlaceholder}
            className={INPUT}
          />
        </Field>
        <Field label="Link">
          <input
            value={value.url ?? ''}
            onChange={event => onChange({ ...value, url: event.target.value })}
            placeholder="https://"
            className={INPUT}
          />
        </Field>
      </div>
    </fieldset>
  )
}
