'use client'

import { INPUT_SM, TEXTAREA } from '@/components/ui'
import type { PlanReference, StudyPlan } from '@/types/chess'

/**
 * What the plan is for and what it works from, at the top of it.
 *
 * Edited in place and saved with the plan, like its name and weeks. The goals are one
 * box, a line each, because that is how they are written; `planBody` drops the empty
 * lines, so a trailing Enter is not a change.
 */
export default function PlanBrief({
  plan,
  onChange,
}: {
  plan: StudyPlan
  onChange: (update: (current: StudyPlan) => StudyPlan) => void
}) {
  const references = plan.references ?? []

  function setReference(index: number, patch: Partial<PlanReference>) {
    onChange(current => ({
      ...current,
      references: (current.references ?? []).map((ref, i) => (i === index ? { ...ref, ...patch } : ref)),
    }))
  }

  return (
    <section className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 grid gap-4 md:grid-cols-2">
      <div className="flex flex-col gap-2">
        <h3 className="text-xs uppercase tracking-wide text-zinc-500">Goals</h3>
        <textarea
          value={(plan.goals ?? []).join('\n')}
          onChange={event => {
            const goals = event.target.value.split('\n')
            onChange(current => ({ ...current, goals }))
          }}
          rows={Math.max(3, (plan.goals ?? []).length + 1)}
          placeholder={'One a line — drill king and pawn endings until they are automatic'}
          aria-label="Goals of this plan, one a line"
          className={TEXTAREA}
        />
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-xs uppercase tracking-wide text-zinc-500">Books and references</h3>
        {references.map((ref, index) => (
          <div key={index} className="flex flex-col gap-1 group/ref">
            <div className="flex items-center gap-2">
              <input
                value={ref.title}
                onChange={event => setReference(index, { title: event.target.value })}
                placeholder="Silman's Complete Endgame Course"
                aria-label="Title"
                className={`${INPUT_SM} flex-1 min-w-0`}
              />
              {ref.url?.trim() && (
                <a
                  href={ref.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs text-sky-400 hover:text-sky-300 shrink-0"
                >
                  open
                </a>
              )}
              <button
                type="button"
                onClick={() =>
                  onChange(current => ({
                    ...current,
                    references: (current.references ?? []).filter((_, i) => i !== index),
                  }))
                }
                title="Remove this reference"
                aria-label="Remove this reference"
                className="text-xs text-zinc-700 hover:text-red-400 transition-colors shrink-0 pointer-coarse:p-2"
              >
                ✕
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                value={ref.note ?? ''}
                onChange={event => setReference(index, { note: event.target.value })}
                placeholder="what it is for: rook endings"
                aria-label="What it is for"
                className={`${INPUT_SM} flex-1 min-w-0`}
              />
              <input
                value={ref.url ?? ''}
                onChange={event => setReference(index, { url: event.target.value })}
                placeholder="link, if any"
                aria-label="Link"
                className={`${INPUT_SM} w-40 min-w-0`}
              />
            </div>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            onChange(current => ({ ...current, references: [...(current.references ?? []), { title: '' }] }))
          }
          className="self-start text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
        >
          + Add a book or reference
        </button>
      </div>
    </section>
  )
}
