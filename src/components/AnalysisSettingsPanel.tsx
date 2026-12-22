'use client'

import { useState } from 'react'
import {
  STANDINGS,
  STANDING_LABEL,
  VERDICT_LABEL,
  type Standing,
} from '@/lib/verdict'
import { saveSettings } from '@/lib/firestore'
import {
  BREADTHS,
  BREADTH_LABEL,
  SEVERITY_LABEL,
  SEVERITY_MARK,
  TRANSITIONS,
  breadthSpan,
  fallKey,
  transitions,
  withGrade,
  type Fall,
} from '@/lib/bands'
import {
  MAX_PHASES,
  SETTING_RANGE,
  SEVERITIES,
  normalizePhases,
  normalizeSettings,
  type AnalysisSettings,
  type NumberSetting,
  type PhaseSetting,
  type Severity,
} from '@/lib/settings'
import { gamePhases } from '@/lib/clocks'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import Panel, { SettingRow } from '@/components/Section'
import Tag from '@/components/ui/Tag'
import { INPUT } from '@/components/ui'

/** In pawns on screen, in centipawns underneath. Nobody thinks in centipawns. */
function pawns(cp: number): string {
  return (cp / 100).toFixed(2).replace(/\.?0+$/, '')
}

/** One number: what it is called, what it does, and its box. */
function Field({
  name,
  label,
  hint,
  value,
  onChange,
}: {
  name: NumberSetting
  label: string
  hint: string
  value: number
  onChange: (next: number) => void
}) {
  const { min, max } = SETTING_RANGE[name]
  const scale = IN_PAWNS.has(name) ? 100 : 1

  return (
    <SettingRow label={<label htmlFor={`setting-${name}`}>{label}</label>} hint={hint}>
      <input
        id={`setting-${name}`}
        type="number"
        value={value / scale}
        min={min / scale}
        max={max / scale}
        step={scale === 100 ? 0.1 : 1}
        onChange={event => onChange(Math.round(Number(event.target.value) * scale))}
        className={`${INPUT} w-24`}
      />
      <span className="text-sm text-ink-3">{UNIT[name]}</span>
    </SettingRow>
  )
}

const IN_PAWNS = new Set<NumberSetting>(['level', 'winning', 'mistake'])

const UNIT: Partial<Record<NumberSetting, string>> = {
  level: 'pawns',
  winning: 'pawns',
  mistake: 'pawns lost',
  lines: 'moves',
  narrow: 'moves',
}

/** The same scale the marks use everywhere else. */
const MARK_TONE: Record<Severity, string> = {
  blunder: 'text-loss',
  mistake: 'text-mistake',
  inaccuracy: 'text-ink-3',
}

/**
 * What a fall costs, as the control that sets it.
 *
 * The table was already the one place every fall is written down with what it counts as,
 * so when every cell became the account's to decide there was nowhere better to put the
 * choice — and nowhere else that could show it in the company of the fifteen others it
 * is being weighed against. Fifteen rows of three chips would be forty-five buttons in a
 * table you are meant to read, so it is one control per row, showing what it is set to.
 *
 * `appearance-none` and no border until you are on it: at rest this has to read as the
 * badge it replaced, because the table is read far more often than it is changed.
 */
function SeverityPicker({
  fall,
  value,
  shown,
  onPick,
}: {
  fall: Fall
  value: Severity
  /** Whether this mark reaches a screen, which is the other half of what the cell says. */
  shown: boolean
  onPick: (severity: Severity) => void
}) {
  const table = TRANSITIONS.find(entry => fallKey(entry) === fallKey(fall))?.severity
  const changed = table !== undefined && table !== value

  return (
    <span className="inline-flex items-center gap-1.5">
      <select
        value={value}
        onChange={event => onPick(event.target.value as Severity)}
        title={
          changed
            ? `You grade this one differently. The table's own answer is ${SEVERITY_LABEL[table]}`
            : shown
              ? 'shown'
              : 'recorded, but left off the screen'
        }
        className={`appearance-none bg-transparent border border-transparent rounded-control -ml-1.5 px-1.5 py-0.5 cursor-pointer outline-none transition-colors hover:border-line-strong hover:bg-inset focus:border-line-strong focus:bg-inset ${
          shown ? MARK_TONE[value] : 'text-ink-3'
        }`}
      >
        {SEVERITIES.map(severity => (
          <option key={severity} value={severity} className="bg-surface text-ink">
            {SEVERITY_MARK[severity]} {SEVERITY_LABEL[severity]}
          </option>
        ))}
      </select>
      {/* a dot rather than a word: on a column of fifteen, "changed" fifteen times is noise */}
      {changed && (
        <span
          className="w-1.5 h-1.5 rounded-full bg-you shrink-0"
          title={`Yours. The table says ${SEVERITY_LABEL[table]}.`}
        />
      )}
    </span>
  )
}

/**
 * The landings worth showing for a row.
 *
 * One rule: a marked move never leaves you better off than you were, so a landing above
 * where it started exists only to keep the table total and would read as nonsense here.
 *
 * It also said `to !== 'winning'`, which was a second rule doing the first one's job
 * badly — it dropped the only landing that is *not* above where it started when the
 * fall begins in `winning`. Every other band had its own row for staying put and that
 * one did not, which is exactly how it looked: a table where `better → better` and
 * `level → level` were listed and `winning → winning` was not.
 */
function landings(fall: { from: Standing; to: Standing[] }): Standing[] {
  const ceiling = STANDINGS.indexOf(fall.from)
  const shown = fall.to.filter(to => STANDINGS.indexOf(to) <= ceiling)
  return shown.length > 0 ? shown : [fall.from]
}

/**
 * The bands a move can actually be played from.
 *
 * Only `mate` is left out: once the mate is on the board every move is the same move,
 * and a row saying so would be a row saying nothing.
 */
const REACHABLE: Standing[] = STANDINGS.filter(standing => standing !== 'mate')

/**
 * The numbers the analysis is a judgement about, and the table of what those judgements
 * come out as.
 *
 * Both halves belong together: every one of these started life as a constant that had to
 * be argued about and changed in code, and the argument was always "what should this
 * word mean". So the screen that sets them is the screen that says what they produce.
 *
 * Nothing is re-analysed when they change. Marks and verdicts are derived as the games
 * are read, so a new band re-reads the whole history on the next load.
 */
export default function AnalysisSettingsPanel({
  userId,
  settings,
  onSaved,
}: {
  userId: string
  settings: AnalysisSettings
  onSaved: (next: AnalysisSettings) => void
}) {
  const [draft, setDraft] = useState(settings)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const set = (key: NumberSetting) => (value: number) => {
    setDraft(prev => ({ ...prev, [key]: value }))
    setSaved(false)
  }

  /**
   * The phases exactly as typed, in the order the rows are in.
   *
   * Deliberately *not* normalised here. Sorting on every keystroke moves the row you
   * are typing in: setting a phase to start at move 4 re-sorted it to second place
   * halfway through typing "45", and the "5" went into whichever field had taken its
   * place. The same shape of bug as a tag picker that closes itself when you pick the
   * first tag — state derived on every change, reordering the thing under your hand.
   *
   * Tidying happens on blur instead, which is a moment you have finished.
   */
  function setPhases(next: PhaseSetting[]) {
    setDraft(prev => ({ ...prev, phases: next }))
    setSaved(false)
  }

  /** Sort, anchor and separate — once you have left the field. */
  function tidyPhases() {
    setDraft(prev => ({ ...prev, phases: normalizePhases(prev.phases) }))
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const next = await saveSettings(userId, draft)
      setDraft(next)
      onSaved(next)
      setSaved(true)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Could not save those settings.')
    } finally {
      setSaving(false)
    }
  }

  // what the numbers actually divide the board into, written out as you type
  const ready = normalizeSettings(draft)
  /**
   * The ranges the rows as typed would produce — in the order they are shown, not the
   * sorted order, so a range always belongs to the row beside it. A phase whose next
   * one starts earlier has no moves in it, and says so rather than printing a
   * backwards range.
   */
  const ranges = gamePhases({ ...ready, phases: draft.phases })

  return (
    <>
      <Panel title="How positions are judged" flush>
        <Field
          name="level"
          label="Level within"
          hint="Inside this the position counts as even"
          value={draft.level}
          onChange={set('level')}
        />
        <Field
          name="winning"
          label="Winning from"
          hint="Past this the game counts as won"
          value={draft.winning}
          onChange={set('winning')}
        />
        <SettingRow label="The bands" hint="A move is graded by the band it falls out of">
          {STANDINGS.filter(standing => standing !== 'mate')
            .reverse()
            .map(standing => (
              <Tag key={standing}>
                {STANDING_LABEL[standing]} {standing === 'winning' && `from +${pawns(ready.winning)}`}
                {standing === 'better' && `from +${pawns(ready.level)}`}
                {standing === 'level' && `±${pawns(ready.level)}`}
                {standing === 'worse' && `from −${pawns(ready.level)}`}
                {standing === 'losing' && `from −${pawns(ready.winning)}`}
              </Tag>
            ))}
        </SettingRow>
      </Panel>

      <Panel title="What gets marked" flush>
        <Field
          name="mistake"
          label="Mark a move from"
          hint="Smaller losses are left alone"
          value={draft.mistake}
          onChange={set('mistake')}
        />
        <SettingRow label="Show" hint="The rest are recorded but hidden">
          {[...SEVERITIES].reverse().map(severity => {
            const on = draft.marks.includes(severity)
            return (
              <Chip
                key={severity}
                active={on}
                onClick={() => {
                  // never all off: a screen with nothing on it is not a setting anyone wants
                  const next = on
                    ? draft.marks.filter(mark => mark !== severity)
                    : SEVERITIES.filter(mark => mark === severity || draft.marks.includes(mark))
                  if (next.length === 0) return
                  setDraft(prev => ({ ...prev, marks: next }))
                  setSaved(false)
                }}
              >
                <span className="first-letter:uppercase">{SEVERITY_LABEL[severity]}</span> {SEVERITY_MARK[severity]}
              </Chip>
            )
          })}
        </SettingRow>
      </Panel>

      <Panel title="What kind of mistake it was" flush>
        <Field
          name="lines"
          label="Moves to compare"
          hint="How many the engine looks at in each marked position. More takes longer"
          value={draft.lines}
          onChange={set('lines')}
        />
        <Field
          name="narrow"
          label="One line to find, at most"
          hint="With this many good moves or fewer, there was a line you had to find"
          value={draft.narrow}
          onChange={set('narrow')}
        />
        <SettingRow label="Good moves" hint="How the count is read">
          {BREADTHS.map(breadth => (
            <Tag key={breadth}>
              {BREADTH_LABEL[breadth]} {breadthSpan(breadth, ready)}
            </Tag>
          ))}
        </SettingRow>
      </Panel>

      <Panel
        title="Game phases"
        meta="counted in your own moves"
        actions={
          draft.phases.length < MAX_PHASES && (
            <Button
              kind="default"
              icon="plus"
              onClick={() =>
                setPhases([
                  ...draft.phases,
                  {
                    name: `Phase ${draft.phases.length + 1}`,
                    from: (draft.phases[draft.phases.length - 1]?.from ?? 0) + 10,
                  },
                ])
              }
            >
              Add a phase
            </Button>
          )
        }
      >
        <div className="flex flex-col gap-1.5">
          {draft.phases.map((phase, index) => {
            const range = ranges[index]
            const first = index === 0

            return (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="number"
                  value={phase.from}
                  min={1}
                  disabled={first}
                  onChange={event => {
                    const typed = Math.round(Number(event.target.value))
                    setPhases(
                      draft.phases.map((entry, at) =>
                        at === index
                          ? { ...entry, from: Number.isFinite(typed) ? typed : entry.from }
                          : entry,
                      ),
                    )
                  }}
                  onBlur={tidyPhases}
                  title={first ? 'A game starts at move one' : 'The first of your moves in this phase'}
                  className={`${INPUT} w-20`}
                />
                <input
                  value={phase.name}
                  onChange={event =>
                    setPhases(
                      draft.phases.map((entry, at) =>
                        at === index ? { ...entry, name: event.target.value } : entry,
                      ),
                    )
                  }
                  aria-label="Phase name"
                  className={`${INPUT} flex-1 min-w-0`}
                />
                <span
                  className={`w-16 text-xs tabular-nums text-right ${
                    range && range.to < range.from ? 'text-mistake' : 'text-ink-3'
                  }`}
                  title={
                    range && range.to < range.from
                      ? 'Nothing falls in this phase. It is sorted when you leave the field'
                      : undefined
                  }
                >
                  {range && range.to < range.from ? 'empty' : range?.label}
                </span>
                <Button
                  kind="quiet"
                  icon="trash"
                  onClick={() => setPhases(draft.phases.filter((entry, at) => at !== index))}
                  disabled={draft.phases.length < 2}
                  title={draft.phases.length < 2 ? 'A game needs at least one phase' : 'Remove this phase'}
                  aria-label="Remove this phase"
                />
              </div>
            )
          })}
        </div>

      </Panel>

      <Panel
        title="What each fall costs, and what it is called"
        actions={
          draft.grades.length > 0 && (
            <Button
              kind="quiet"
              onClick={() => {
                setDraft(prev => ({ ...prev, grades: [] }))
                setSaved(false)
              }}
            >
              Undo your {draft.grades.length === 1 ? 'one change' : `${draft.grades.length} changes`}
            </Button>
          )
        }
        flush
      >
        <div className="overflow-x-auto">
          <table className="tbl min-w-[36rem]">
            <thead>
              <tr>
                <th>The fall</th>
                <th>Counts as</th>
                {BREADTHS.map(breadth => (
                  <th key={breadth}>
                    {BREADTH_LABEL[breadth]}
                    <span className="text-ink-3">
                      {', '}
                      {breadthSpan(breadth, ready)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* graded as this account grades it, so the switch above moves a row here */}
              {transitions(ready)
                .filter(fall => REACHABLE.includes(fall.from))
                .map((fall, index) => (
                <tr key={index}>
                  <td className="whitespace-nowrap">
                    {STANDING_LABEL[fall.from]} to{' '}
                    {landings(fall).map(to => STANDING_LABEL[to]).join(' or ')}
                  </td>
                  <td className="whitespace-nowrap">
                    <SeverityPicker
                      fall={fall}
                      value={fall.severity}
                      shown={draft.marks.includes(fall.severity)}
                      onPick={severity => {
                        setDraft(prev => ({
                          ...prev,
                          grades: withGrade(prev.grades, fall, severity),
                        }))
                        setSaved(false)
                      }}
                    />
                  </td>
                  {BREADTHS.map(breadth => (
                    <td key={breadth}>
                      {VERDICT_LABEL[fall[breadth] as keyof typeof VERDICT_LABEL]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

      </Panel>

      <div className="flex items-center gap-3 flex-wrap">
        <Button busy={saving} onClick={save}>
          Save settings
        </Button>
        <Button
          kind="quiet"
          onClick={() => {
            setDraft(normalizeSettings(undefined))
            setSaved(false)
          }}
        >
          Back to defaults
        </Button>
        {saved && <span className="text-sm text-win">Saved</span>}
        {error && <span className="text-sm text-loss">{error}</span>}
      </div>
    </>
  )
}
