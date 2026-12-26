'use client'

import { useMemo, useState } from 'react'
import Button from '@/components/Button'
import LineBoards, { type PlayFrom } from '@/components/LineBoards'
import MoveTreeBoard from '@/components/MoveTreeBoard'
import Panel from '@/components/Section'
import { Notice } from '@/components/ui/States'
import { ESSENTIALS_SECTIONS, hasMethod, pointText } from '@/lib/pattern'
import { emptyTree } from '@/lib/movetree'
import { playLabel, sideToMove } from '@/lib/board'
import type { PatternRecord } from '@/types/chess'

const TITLE_INK = { neutral: '', breaks: 'text-loss', survives: 'text-win' } as const

/**
 * A pattern as something to study: the board on the left, what is written about it on the
 * right. The cards come from `ESSENTIALS_SECTIONS`, so a question cannot be asked by the
 * form and missing here.
 */
export default function PatternStudy({
  pattern,
  onTakeApart,
  playFrom,
  under,
  children,
}: {
  pattern: PatternRecord
  onTakeApart: () => void
  playFrom: PlayFrom
  /** What goes under an example's board, by its place in the list. */
  under: (index: number) => React.ReactNode
  /** What else belongs in the right column, under the answers. */
  children?: React.ReactNode
}) {
  /** A changed position being looked at instead of the example: the one the drill asks about. */
  const [preview, setPreview] = useState<string | null>(null)

  return (
    <div className="grid nav:grid-cols-2 gap-6 items-start">
      <div className="min-w-0 nav:sticky nav:top-0">
        {preview ? (
          <PreviewBoard fen={preview} onClose={() => setPreview(null)} playFrom={playFrom} />
        ) : pattern.examples.length > 0 ? (
          <LineBoards lines={pattern.examples} playFrom={playFrom} under={under} />
        ) : (
          <Notice
            action={
              <Button kind="default" onClick={onTakeApart}>
                Add an example
              </Button>
            }
          >
            No example yet. Paste a position or a game and it shows here.
          </Notice>
        )}
      </div>

      <div className="min-w-0 grid sm:grid-cols-2 gap-4 items-start">
        {hasMethod(pattern) && pattern.essentials
          ? ESSENTIALS_SECTIONS.map(section => {
              const points = pattern.essentials![section.key].filter(point => point.text.trim().length > 0)
              // an unanswered question is left out: this is the read, the form is where it is asked
              if (points.length === 0) return null

              return (
                <Panel
                  key={section.key}
                  title={<span className={TITLE_INK[section.tone]}>{section.short}</span>}
                  className={section.tone === 'neutral' ? 'sm:col-span-2' : ''}
                >
                  <ul className="flex flex-col gap-3">
                    {points.map(point => {
                      const shown = preview !== null && preview === point.fen
                      return (
                        <li key={point.id} className="flex flex-col items-start gap-0.5">
                          <span className="text-base text-ink">{pointText(point.text)}</span>
                          {point.why && <span className="text-sm text-ink-3">{point.why}</span>}
                          {point.fen && (
                            <Button
                              kind="quiet"
                              size="sm"
                              className="-ml-2.5"
                              aria-pressed={shown}
                              onClick={() => setPreview(shown ? null : point.fen!)}
                            >
                              {shown ? 'Back to the example' : 'Show this position'}
                            </Button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </Panel>
              )
            })
          : pattern.conditions.length > 0 && (
              <Panel title="When it applies" className="sm:col-span-2">
                <ul className="flex flex-col gap-3">
                  {pattern.conditions.map((condition, index) => (
                    <li key={index} className="text-base text-ink">
                      {condition}
                    </li>
                  ))}
                </ul>
              </Panel>
            )}

        {!hasMethod(pattern) && (
          <div className="sm:col-span-2">
            <Notice
              action={
                <Button kind="default" onClick={onTakeApart}>
                  Answer the questions
                </Button>
              }
            >
              Write what each piece does, the weakness it needs, and what stops it. That is what Internalise asks about.
            </Notice>
          </div>
        )}

        <div className="sm:col-span-2 min-w-0 flex flex-col gap-4">{children}</div>
      </div>
    </div>
  )
}

/** The pattern's position with one thing changed, read from whichever side is to move. */
function PreviewBoard({ fen, onClose, playFrom }: { fen: string; onClose: () => void; playFrom: PlayFrom }) {
  const tree = useMemo(() => emptyTree(fen), [fen])

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-base font-medium text-ink">
          The changed position <span className="text-sm font-normal text-ink-3">{playLabel(sideToMove(fen))}</span>
        </span>
        <Button kind="quiet" size="sm" onClick={onClose}>
          Back to the example
        </Button>
      </div>
      <MoveTreeBoard
        tree={tree}
        path={[]}
        onPath={() => {}}
        orientation={sideToMove(fen)}
        footer={playFrom(fen, [], sideToMove(fen))}
      />
    </div>
  )
}
