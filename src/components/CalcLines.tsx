'use client'

import { useState } from 'react'
import { insertCalcLineAfter, newCalcLine, withCalcLine } from '@/lib/daily'
import type { CalcLine, CalcVerdict } from '@/types/chess'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import { INPUT_TIGHT as INPUT } from '@/components/ui'


/** The rule down the left of a line, which says what you concluded about it. */
const RULE: Record<CalcVerdict | 'open', string> = {
  holds: 'border-win/40',
  rejected: 'border-loss/40',
  open: 'border-line-strong',
}

const VERDICT_WORD: Record<CalcVerdict, string> = { holds: 'Works', rejected: 'Rejected' }

const WHY_PLACEHOLDER: Record<CalcVerdict, string> = {
  holds: 'Why it works',
  rejected: 'What refutes it',
}

/**
 * The lines calculated for one move, written as text and laid out as a tree.
 *
 * Written in one box with brackets, a calculation is a paragraph you have to parse to
 * read: which line is the main one, which is a reply to which, which you threw out. Here
 * each line is a row, a sub-variation sits indented under the line it branches from, and
 * the rule down its left says what you concluded — green for works, red for rejected —
 * so the lines you ruled out read as ruled out without reading them.
 *
 * Nothing is played on a board and nothing is analysed. The point is the order of the
 * thinking, and a board would be a second thing to keep in step with the text.
 */
export default function CalcLines({
  lines,
  onChange,
}: {
  lines: CalcLine[]
  onChange: (next: CalcLine[]) => void
}) {
  /** The line just made, which takes the focus — so Enter, then typing, is the whole gesture. */
  const [fresh, setFresh] = useState<string | null>(null)

  function add(after?: string) {
    const line = newCalcLine()
    setFresh(line.id)
    onChange(after ? insertCalcLineAfter(lines, after, line) : [...lines, line])
  }

  function addSub(parent: string) {
    const line = newCalcLine()
    setFresh(line.id)
    onChange(
      withCalcLine(lines, parent, current => ({
        ...current,
        children: [...(current.children ?? []), line],
      })),
    )
  }

  function edit(id: string, update: (line: CalcLine) => CalcLine | null) {
    onChange(withCalcLine(lines, id, update))
  }

  function renderLine(line: CalcLine, depth: number) {
    const verdict = line.verdict
    const showWhy = verdict !== undefined || (line.why ?? '').length > 0

    return (
      <li key={line.id} className="flex flex-col gap-1.5">
        <div className={`border-l-2 pl-2.5 flex flex-col gap-1.5 ${RULE[verdict ?? 'open']}`}>
          {/*
            A textarea that grows with what is in it rather than an input, because a line
            of calculation runs long and one cut off at the edge of the box is the thing
            this is meant to make readable. Enter still means "the next line", so a line
            wraps but is never broken by hand.
          */}
          <textarea
            value={line.text}
            rows={1}
            autoFocus={line.id === fresh}
            onChange={event =>
              edit(line.id, current => ({
                ...current,
                text: event.target.value.replace(/\s*\n\s*/g, ' '),
              }))
            }
            onKeyDown={event => {
              if (event.key === 'Enter') {
                event.preventDefault()
                add(line.id)
              }
            }}
            placeholder={depth === 0 ? '27. e6 Rc7 28. exf7 Kh8' : '28. e7 Rxe7'}
            aria-label="The line"
            className={`${INPUT} w-full resize-none field-sizing-content ${
              verdict === 'rejected' ? 'text-ink-2' : ''
            }`}
          />

          <div className="flex items-center gap-2 flex-wrap">
            <span className="flex items-center gap-1.5">
              {(['holds', 'rejected'] as CalcVerdict[]).map(option => (
                <Chip
                  key={option}
                  active={verdict === option}
                  onClick={() =>
                    edit(line.id, current => ({
                      ...current,
                      verdict: current.verdict === option ? undefined : option,
                    }))
                  }
                >
                  {VERDICT_WORD[option]}
                </Chip>
              ))}
            </span>

            {showWhy && (
              <input
                value={line.why ?? ''}
                onChange={event =>
                  edit(line.id, current => ({ ...current, why: event.target.value }))
                }
                placeholder={verdict ? WHY_PLACEHOLDER[verdict] : 'Why'}
                aria-label="Why"
                className={`${INPUT} flex-1 min-w-[10rem]`}
              />
            )}

            <span className={`flex items-center ${showWhy ? '' : 'ml-auto'}`}>
              <Button kind="quiet" size="sm" onClick={() => addSub(line.id)}>
                Add a reply
              </Button>
              <Button
                kind="quiet"
                size="sm"
                icon="trash"
                onClick={() => edit(line.id, () => null)}
                aria-label="Remove this line and what is under it"
                title="Remove this line and what is under it"
              />
            </span>
          </div>

          {line.children && line.children.length > 0 && (
            <ul className="flex flex-col gap-2 pl-3 pt-0.5">
              {line.children.map(child => renderLine(child, depth + 1))}
            </ul>
          )}
        </div>
      </li>
    )
  }

  return (
    <div className="flex flex-col gap-2">
      {lines.length > 0 && (
        <ul className="flex flex-col gap-2">{lines.map(line => renderLine(line, 0))}</ul>
      )}
      <Button kind="default" size="sm" icon="plus" onClick={() => add()} className="self-start">
        Add a line
      </Button>
    </div>
  )
}

/** The same tree read back, with nothing to edit — for the post-mortem. */
export function CalcLinesView({ lines }: { lines: CalcLine[] }) {
  function renderLine(line: CalcLine) {
    const verdict = line.verdict
    return (
      <li
        key={line.id}
        className={`border-l-2 pl-2.5 flex flex-col gap-0.5 ${RULE[verdict ?? 'open']}`}
      >
        <span className="flex items-baseline gap-2 flex-wrap">
          <span
            className={`text-sm ${
              verdict === 'rejected' ? 'text-ink-3' : 'text-ink'
            }`}
          >
            {line.text || 'Nothing written'}
          </span>
          {verdict && (
            <span
              className={`text-sm ${
                verdict === 'holds' ? 'text-win' : 'text-loss'
              }`}
            >
              {VERDICT_WORD[verdict]}
            </span>
          )}
        </span>
        {line.why && <span className="text-sm text-ink-2">{line.why}</span>}
        {line.children && line.children.length > 0 && (
          <ul className="flex flex-col gap-1 pl-3 pt-1">{line.children.map(renderLine)}</ul>
        )}
      </li>
    )
  }

  return <ul className="flex flex-col gap-1">{lines.map(renderLine)}</ul>
}
