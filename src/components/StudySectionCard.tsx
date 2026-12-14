'use client'

import type { ComponentProps } from 'react'
import DragHandle from '@/components/DragHandle'

import Link from 'next/link'
import ColorDot from '@/components/ColorDot'
import GameRow from '@/components/GameRow'
import LineBoards from '@/components/LineBoards'
import LineEditor from '@/components/LineEditor'
import LinkPicker from '@/components/LinkPicker'
import Outline from '@/components/Outline'
import OutlineEditor from '@/components/OutlineEditor'
import { Spinner } from '@/components/PageShell'
import Panel from '@/components/Section'
import StatBlockCard from '@/components/StatBlockCard'
import StudyIdeaList from '@/components/StudyIdeaList'
import StudyLinks from '@/components/StudyLinks'
import { guideProgress } from '@/lib/exercise'
import { modelGameLabel, modelGameMeta, plyLabel, sortModelGames } from '@/lib/model-game'
import { withFrom } from '@/lib/nav'
import { buildOpeningTree, formatMoves, openingLabel, type RouteStep } from '@/lib/opening'
import {
  DESCRIPTION_LABEL,
  describedBy,
  emptyLine,
  emptyPositionLine,
} from '@/lib/pattern'
import { computeSplit } from '@/lib/stats'
import { RANKS, RANK_LABEL, moveIdeaTo } from '@/lib/study'
import {
  SECTION_KIND_BADGE,
  SECTION_KIND_LABEL,
  emptySectionIdea,
  proseText,
  sectionCount,
  sectionIdeas,
  sectionKind,
  withProse,
} from '@/lib/study-sections'
import { toggleId } from '@/lib/studies'
import { orderedStudyTags, studyTagName, studyTagPill, type StudyTag } from '@/lib/study-tags'
import TagPills from '@/components/TagPills'
import {
  COLOR_LABEL,
  type Color,
  type ExerciseGuide,
  type GameRecord,
  type IdeaRank,
  type ModelGame,
  type OpeningLine,
  type PatternRecord,
  type StudyIdea,
  type StudyLink,
  type StudyLinkSectionId,
  type StudyRecord,
  type StudySection,
  type StudySectionTemplate,
} from '@/types/chess'
import { INPUT } from '@/components/ui'


/** How many games a results section lists before handing you to the dashboard. */
const SHOWN_GAMES = 8

/**
 * What every section is drawn against: the collections it points into, and the slice a
 * results section reads.
 *
 * One object rather than fifteen props, and computed **once by the page** rather than per
 * section: the games slice is a replay of a thousand documents, and two results sections
 * on one study read the same openings — so a section measuring its own would pay for it
 * twice and could disagree with its neighbour about the same number.
 */
export interface SectionData {
  userId: string
  /** This study's own path, for the `from` every link out carries. */
  here: string
  studyId: string
  studies: StudyRecord[]
  patterns: PatternRecord[]
  openings: OpeningLine[]
  models: ModelGame[]
  guides: ExerciseGuide[]
  /** null while the thousand game documents are still being read. */
  games: GameRecord[] | null
  /** Every game that reached any saved line this study points at, newest first. */
  slice: GameRecord[]
  split: ReturnType<typeof computeSplit>
  routes: Map<string, RouteStep[]>
  tree: ReturnType<typeof buildOpeningTree>
  /** Every opening id this study points at, from all of its openings sections. */
  openingIds: string[]
  /** The tag vocabulary, since a study stores a tag's id and draws its name. */
  vocabulary: StudyTag[]
  /** The pattern vocabulary, for the tags on a linked pattern's row. */
  patternVocabulary: StudyTag[]
}

/** The heading's figure. Nothing at all when the section is empty: a `0` is not a figure. */
function countMeta(section: StudySection, template: StudySectionTemplate): string | undefined {
  const count = sectionCount(section)
  if (count === 0) return undefined

  const spec = sectionKind(template.kind)
  switch (spec.content) {
    case 'boards': {
      // the explanation over them is not one
      const boards = section.boards?.length ?? 0
      return boards > 0 ? `${boards} board${boards === 1 ? '' : 's'}` : undefined
    }
    case 'studies':
    case 'patternIds':
    case 'guideIds':
      return `${count} linked`
    case 'games':
      return `${count} cited`
    case 'openingIds':
      return `${count} line${count === 1 ? '' : 's'}`
    case 'links':
      return `${count} link${count === 1 ? '' : 's'}`
    default:
      return undefined
  }
}

/**
 * One section of a study: the panel its template describes, holding what this study put
 * in it.
 *
 * The template decides the name, the prompt and the behaviour; the kind decides which of
 * these bodies is drawn. A section whose template is **gone** is still drawn — as a panel
 * saying so, with a control to take it off — because what is in it is prose somebody
 * wrote, and a definition deleted elsewhere must not take it with it.
 */
export default function StudySectionCard({
  section,
  template,
  editing,
  data,
  onChange,
  onRemove,
  handle,
}: {
  section: StudySection
  /** The section as it is set up, or null where the template has been deleted. */
  template: StudySectionTemplate | null
  editing: boolean
  data: SectionData
  onChange: (update: (current: StudySection) => StudySection) => void
  onRemove: () => void
  /** What the drag handle needs from the list's reorder hook. */
  handle: ComponentProps<typeof DragHandle>
}) {
  if (!template) {
    return (
      <Panel id={`studysection-orphan-${section.id}`} title="A section that is no longer set up">
        <p className="text-sm text-zinc-600">
          Whatever this section was has been deleted from the section templates. What is in it is
          still stored — add the section back on the templates screen to read it, or take it off
          this study.
        </p>
        {editing && (
          <button
            onClick={onRemove}
            className="self-start text-xs text-zinc-600 hover:text-red-400 transition-colors"
          >
            Take it off this study
          </button>
        )}
      </Panel>
    )
  }

  const title = section.title?.trim() || template.title

  return (
    <Panel
      // one you named folds by itself; the rest fold by what they are, on every study
      id={`studysection-${section.title?.trim() ? section.id : template.id}`}
      title={title}
      meta={countMeta(section, template)}
      actions={
        editing && (
          <div className="flex items-center gap-2">
            <DragHandle {...handle} />
            <span
              className={`text-[10px] uppercase tracking-wide px-1.5 py-0.5 rounded border ${
                SECTION_KIND_BADGE[template.kind]
              }`}
            >
              {SECTION_KIND_LABEL[template.kind]}
            </span>
            <button
              onClick={onRemove}
              title="Take this section off the study. What is in it goes with it."
              className="text-xs text-zinc-600 hover:text-red-400 transition-colors"
            >
              ✕
            </button>
          </div>
        )
      }
    >
      {editing && (
        <input
          value={section.title ?? ''}
          onChange={event => {
            const next = event.target.value
            onChange(current => ({ ...current, title: next }))
          }}
          placeholder={`${template.title} — or its own name here`}
          aria-label={`Name of this ${template.title} section`}
          className={`${INPUT} w-full sm:max-w-sm`}
        />
      )}
      <SectionBody
        section={section}
        template={template}
        editing={editing}
        data={data}
        onChange={onChange}
      />
    </Panel>
  )
}

function SectionBody({
  section,
  template,
  editing,
  data,
  onChange,
}: {
  section: StudySection
  template: StudySectionTemplate
  editing: boolean
  data: SectionData
  onChange: (update: (current: StudySection) => StudySection) => void
}) {
  switch (template.kind) {
    case 'prose':
      // columns and ranks need a list to sort lines into; without them it is one text
      return template.sides || template.ranks ? (
        <Prose section={section} template={template} editing={editing} onChange={onChange} />
      ) : (
        <FreeText section={section} template={template} editing={editing} onChange={onChange} />
      )
    case 'text':
      return (
        <FreeText section={section} template={template} editing={editing} onChange={onChange} />
      )
    case 'boards':
      return <Boards section={section} template={template} editing={editing} onChange={onChange} />
    case 'openings':
      return (
        <Openings
          section={section}
          template={template}
          editing={editing}
          data={data}
          onChange={onChange}
        />
      )
    case 'results':
      return <Results template={template} data={data} />
    case 'patterns':
      return (
        <Patterns
          section={section}
          template={template}
          editing={editing}
          data={data}
          onChange={onChange}
        />
      )
    case 'studies':
      return (
        <Studies
          section={section}
          template={template}
          editing={editing}
          data={data}
          onChange={onChange}
        />
      )
    case 'exercises':
      return (
        <Exercises
          section={section}
          template={template}
          editing={editing}
          data={data}
          onChange={onChange}
        />
      )
    case 'models':
      return (
        <Models
          section={section}
          template={template}
          editing={editing}
          data={data}
          onChange={onChange}
        />
      )
    case 'links':
      return <Links section={section} template={template} editing={editing} onChange={onChange} />
  }
}

/* ---------------------------------------------------------------------- prose */

/**
 * A list of lines, optionally split by side and ranked.
 *
 * One kind rather than three, because the difference between an overview and the plans
 * was never the editor: it is two columns and a pair of headings. So the section you set
 * up says whether it has them, and a study that wants both gets two sections of the same
 * kind — which is the thing the fixed page could not do.
 */
function Prose({
  section,
  template,
  editing,
  onChange,
}: {
  section: StudySection
  template: StudySectionTemplate
  editing: boolean
  onChange: (update: (current: StudySection) => StudySection) => void
}) {
  const placeholder = template.placeholder ?? 'One line'
  const ranks: (IdeaRank | undefined)[] = template.ranks ? RANKS : [undefined]
  const sides: (Color | undefined)[] = template.sides ? ['white', 'black'] : [undefined]

  const setIdea = (id: string, next: StudyIdea) =>
    onChange(current => ({
      ...current,
      ideas: (current.ideas ?? []).map(idea => (idea.id === id ? next : idea)),
    }))

  const removeIdea = (id: string) =>
    onChange(current => ({
      ...current,
      ideas: (current.ideas ?? []).filter(idea => idea.id !== id),
    }))

  const moveBy = (id: string, to: number) =>
    onChange(current => ({ ...current, ideas: moveIdeaTo(current.ideas ?? [], id, to) }))

  const add = (idea: StudyIdea) =>
    onChange(current => ({ ...current, ideas: [...(current.ideas ?? []), idea] }))

  return (
    <>
      {/* written while this section was one text, before it was split into columns */}
      {section.note?.trim() && (
        <Explanation section={section} editing={editing} placeholder="" onChange={onChange} />
      )}
      <div className={template.sides ? 'grid lg:grid-cols-2 gap-x-6 gap-y-5' : 'flex flex-col gap-4'}>
        {sides.map(side => (
          <div key={side ?? 'both'} className="flex flex-col gap-4">
            {side && (
              <h3 className="text-xs uppercase tracking-wide text-zinc-500">{COLOR_LABEL[side]}</h3>
            )}

            {ranks.map(rank => {
              const ideas = sectionIdeas(section, side, rank)

              // a sideline nobody has written is not worth a heading of its own, and the
              // prompt is said once per column rather than once per rank
              if (!editing && ideas.every(idea => idea.text.trim().length === 0)) {
                return rank === undefined || rank === 'main' ? (
                  <p key={rank ?? 'all'} className="text-sm text-zinc-600">
                    {template.hint}
                  </p>
                ) : null
              }

              return (
                <div key={rank ?? 'all'} className="flex flex-col gap-2">
                  {rank && (
                    <h4 className="text-[11px] uppercase tracking-wide text-zinc-600">
                      {RANK_LABEL[rank]}
                    </h4>
                  )}
                  <StudyIdeaList
                    ideas={ideas}
                    editing={editing}
                    hint={template.hint}
                    placeholder={placeholder}
                    addLabel="+ Add a line"
                    onChange={setIdea}
                    onRemove={removeIdea}
                    onMove={moveBy}
                    onAdd={() => add(emptySectionIdea(side, rank))}
                  />
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ free text */

function FreeText({
  section,
  template,
  editing,
  onChange,
}: {
  section: StudySection
  template: StudySectionTemplate
  editing: boolean
  onChange: (update: (current: StudySection) => StudySection) => void
}) {
  const text = proseText(section)

  if (!editing) {
    return text.trim().length === 0 ? (
      <p className="text-sm text-zinc-600">{template.hint}</p>
    ) : (
      <Outline text={text} />
    )
  }

  return (
    <OutlineEditor
      value={text}
      onChange={next => onChange(current => withProse(current, next))}
      placeholder={template.placeholder ?? template.hint}
      label={section.title?.trim() || template.title}
    />
  )
}

/** What is written over a section's own content, in the same free text. */
function Explanation({
  section,
  editing,
  placeholder,
  onChange,
}: {
  section: StudySection
  editing: boolean
  placeholder: string
  onChange: (update: (current: StudySection) => StudySection) => void
}) {
  const note = section.note ?? ''
  if (!editing) return note.trim().length > 0 ? <Outline text={note} /> : null

  return (
    <OutlineEditor
      value={note}
      onChange={next => onChange(current => ({ ...current, note: next }))}
      placeholder={placeholder}
      label="Explanation"
    />
  )
}

/* --------------------------------------------------------------------- boards */

function Boards({
  section,
  template,
  editing,
  onChange,
}: {
  section: StudySection
  template: StudySectionTemplate
  editing: boolean
  onChange: (update: (current: StudySection) => StudySection) => void
}) {
  const boards = section.boards ?? []

  return (
    <>
      <Explanation
        section={section}
        editing={editing}
        placeholder="What this is, for every board below"
        onChange={onChange}
      />

      {boards.length === 0 ? (
        !editing && <p className="text-sm text-zinc-600">{template.hint}</p>
      ) : editing ? (
        <div className="flex flex-col gap-2">
          {boards.map((line, index) => (
            <LineEditor
              key={index}
              line={line}
              titlePlaceholder={`Example ${index + 1}`}
              notePlaceholder="What to notice here — the pawn is weak the moment the queens come off"
              onChange={next =>
                onChange(current => ({
                  ...current,
                  boards: (current.boards ?? []).map((entry, at) => (at === index ? next : entry)),
                }))
              }
              onRemove={() =>
                onChange(current => ({
                  ...current,
                  boards: (current.boards ?? []).filter((_, at) => at !== index),
                }))
              }
            />
          ))}
        </div>
      ) : (
        <LineBoards lines={boards} split />
      )}

      {editing && (
        /*
          Two buttons, because the two are not the same thing to write — the pattern
          form's own rule. A line is the moves from the start; a position is the board you
          were handed without the game it came from.
        */
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() =>
              onChange(current => ({
                ...current,
                boards: [...(current.boards ?? []), emptyLine()],
              }))
            }
            className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            + Add a line
          </button>
          <button
            type="button"
            onClick={() =>
              onChange(current => ({
                ...current,
                boards: [...(current.boards ?? []), emptyPositionLine()],
              }))
            }
            title="Start from a FEN and play the moves on top of it"
            className="text-xs text-zinc-500 hover:text-zinc-200 transition-colors"
          >
            + Add a position
          </button>
        </div>
      )}
    </>
  )
}

/* ------------------------------------------------------------------- openings */

function Openings({
  section,
  template,
  editing,
  data,
  onChange,
}: {
  section: StudySection
  template: StudySectionTemplate
  editing: boolean
  data: SectionData
  onChange: (update: (current: StudySection) => StudySection) => void
}) {
  const ids = section.openingIds ?? []
  const toggle = (id: string) =>
    onChange(current => ({ ...current, openingIds: toggleId(current.openingIds ?? [], id) }))

  return (
    <>
      {ids.length === 0 ? (
        !editing && <p className="text-sm text-zinc-600">{template.hint}</p>
      ) : (
        <div className="flex flex-col divide-y divide-zinc-800 border border-zinc-800 rounded-xl overflow-hidden">
          {ids.map(id => {
            const opening = data.openings.find(entry => entry.id === id)

            return (
              <div
                key={id}
                className="flex items-center gap-3 px-4 py-3 bg-zinc-900 hover:bg-zinc-800 transition-colors"
              >
                {opening ? (
                  <Link
                    href={withFrom(`/openings/${id}`, data.here)}
                    className="min-w-0 flex-1 flex flex-col"
                  >
                    <span className="flex items-center gap-2">
                      <ColorDot color={opening.color} />
                      <span className="text-sm text-zinc-200 truncate">{opening.name}</span>
                    </span>
                    <span className="text-xs text-zinc-600 font-mono truncate">
                      {formatMoves(opening.moves)}
                    </span>
                  </Link>
                ) : (
                  <span className="flex-1 text-xs text-zinc-600">
                    A saved line that is no longer there.
                  </span>
                )}
                {editing && (
                  <button
                    onClick={() => toggle(id)}
                    className="shrink-0 text-xs text-zinc-600 hover:text-red-400 transition-colors"
                  >
                    ✕
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {editing && (
        <LinkPicker
          items={data.openings.map(opening => ({
            id: opening.id,
            label: openingLabel(opening),
            meta: formatMoves(opening.moves),
          }))}
          selected={ids}
          onToggle={toggle}
          addLabel="+ Link a saved line"
          placeholder="Find a line"
          empty="Nothing saved yet — the openings page is where a line starts."
        />
      )}
    </>
  )
}

/* -------------------------------------------------------------------- results */

/**
 * How your own games there have gone — read off the dashboard's own slice for whatever
 * saved lines this study points at, and storing nothing.
 *
 * It reads the **study's** openings rather than a list of its own, which makes it the one
 * section that points at another: there is one answer to which lines this study is about,
 * and asking for it twice is how two panels come to disagree.
 */
function Results({ template, data }: { template: StudySectionTemplate; data: SectionData }) {
  if (data.openingIds.length === 0) {
    return <p className="text-sm text-zinc-600">{template.hint}</p>
  }

  if (data.games === null) {
    return (
      <p className="text-sm text-zinc-600 flex items-center gap-2">
        <Spinner size="w-3.5 h-3.5" /> Reading your games…
      </p>
    )
  }

  if (data.slice.length === 0) {
    return <p className="text-sm text-zinc-600">{template.hint}</p>
  }

  const shown = data.slice.slice(0, SHOWN_GAMES)

  return (
    <>
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-xs text-zinc-500 tabular-nums">
          {data.slice.length} game{data.slice.length === 1 ? '' : 's'} · {data.split.overall.score}%
        </span>
        <span className="flex h-1.5 w-20 rounded-full overflow-hidden bg-zinc-800">
          <span className="bg-emerald-500" style={{ width: `${data.split.overall.winPct}%` }} />
          <span className="bg-zinc-500" style={{ width: `${data.split.overall.drawPct}%` }} />
          <span className="bg-red-500" style={{ width: `${data.split.overall.lossPct}%` }} />
        </span>
        <Link
          href={`/dashboard?opening=${data.openingIds[0]}`}
          className="ml-auto text-xs text-zinc-500 hover:text-zinc-200"
        >
          In the dashboard →
        </Link>
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        <StatBlockCard label="Overall" stats={data.split.overall} />
        <StatBlockCard label={COLOR_LABEL.white} stats={data.split.white} />
        <StatBlockCard label={COLOR_LABEL.black} stats={data.split.black} />
      </div>

      <div className="-mx-5 flex flex-col divide-y divide-zinc-800 border-y border-zinc-800">
        {shown.map(game => (
          <GameRow
            key={game.id}
            userId={data.userId}
            game={game}
            route={data.routes.get(game.id) ?? []}
            href={withFrom(`/games/${game.id}`, data.here)}
          />
        ))}
      </div>
    </>
  )
}

/* ------------------------------------------------------------------- patterns */

function Patterns({
  section,
  template,
  editing,
  data,
  onChange,
}: {
  section: StudySection
  template: StudySectionTemplate
  editing: boolean
  data: SectionData
  onChange: (update: (current: StudySection) => StudySection) => void
}) {
  const ids = section.patternIds ?? []
  const toggle = (id: string) =>
    onChange(current => ({ ...current, patternIds: toggleId(current.patternIds ?? [], id) }))

  return (
    <>
      {ids.length === 0 ? (
        !editing && <p className="text-sm text-zinc-600">{template.hint}</p>
      ) : (
        <div className="flex flex-col divide-y divide-zinc-800 border border-zinc-800 rounded-xl overflow-hidden">
          {ids.map(id => {
            const pattern = data.patterns.find(entry => entry.id === id)
            if (!pattern) {
              return (
                <span key={id} className="px-4 py-3 bg-zinc-900 text-xs text-zinc-600">
                  A pattern that is no longer there.
                  {editing && (
                    <button
                      onClick={() => toggle(id)}
                      className="ml-2 text-zinc-500 hover:text-red-400"
                    >
                      Remove
                    </button>
                  )}
                </span>
              )
            }

            return (
              <div
                key={id}
                className="flex items-center gap-3 px-4 py-3 bg-zinc-900 hover:bg-zinc-800 transition-colors"
              >
                <Link
                  href={withFrom(`/patterns/${id}`, data.here)}
                  className="flex items-center gap-3 min-w-0 flex-1"
                >
                  <span className="min-w-0 flex-1 text-sm text-zinc-200 truncate">
                    {pattern.name}
                  </span>
                  <TagPills tags={pattern.tags} vocabulary={data.patternVocabulary} max={3} />
                  {/* the finder's own words, so a row here and a chip there match */}
                  <span className="shrink-0 text-xs text-zinc-600">
                    {DESCRIPTION_LABEL[describedBy(pattern)]}
                  </span>
                </Link>
                {editing && (
                  <button
                    onClick={() => toggle(id)}
                    className="shrink-0 text-xs text-zinc-600 hover:text-red-400 transition-colors"
                  >
                    ✕
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {editing && (
        <LinkPicker
          items={data.patterns.map(pattern => ({
            id: pattern.id,
            label: pattern.name,
            meta: pattern.tags.map(tag => studyTagName(tag, data.patternVocabulary)).join(' · '),
          }))}
          selected={ids}
          onToggle={toggle}
          addLabel="+ Link a pattern"
          placeholder="Find a pattern"
          empty="Nothing written up yet — the patterns page is where one starts."
        />
      )}
    </>
  )
}

/* -------------------------------------------------------------------- studies */

function Studies({
  section,
  template,
  editing,
  data,
  onChange,
}: {
  section: StudySection
  template: StudySectionTemplate
  editing: boolean
  data: SectionData
  onChange: (update: (current: StudySection) => StudySection) => void
}) {
  const refs = section.studies ?? []

  const toggle = (studyId: string) =>
    onChange(current => {
      const list = current.studies ?? []
      return {
        ...current,
        studies: list.some(ref => ref.studyId === studyId)
          ? list.filter(ref => ref.studyId !== studyId)
          : [...list, { studyId }],
      }
    })

  const setNote = (studyId: string, note: string) =>
    onChange(current => ({
      ...current,
      studies: (current.studies ?? []).map(ref =>
        ref.studyId === studyId ? { ...ref, note } : ref,
      ),
    }))

  return (
    <>
      {refs.length === 0 ? (
        !editing && <p className="text-sm text-zinc-600">{template.hint}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {refs.map(ref => {
            const target = data.studies.find(entry => entry.id === ref.studyId)

            return (
              <div
                key={ref.studyId}
                className="border border-zinc-800 rounded-lg px-3 py-2.5 flex flex-col gap-1.5"
              >
                <div className="flex items-center gap-2">
                  {target ? (
                    <Link
                      href={withFrom(`/studies/${ref.studyId}`, data.here)}
                      className="min-w-0 flex items-center gap-2 flex-1"
                    >
                      <span className="text-sm text-zinc-200 truncate">{target.name}</span>
                      {orderedStudyTags(target.tags, data.vocabulary)
                        .slice(0, 3)
                        .map(tag => (
                          <span
                            key={tag}
                            className={`shrink-0 text-[11px] px-2 py-0.5 rounded-full border ${studyTagPill(tag, data.vocabulary)}`}
                          >
                            {studyTagName(tag, data.vocabulary)}
                          </span>
                        ))}
                    </Link>
                  ) : (
                    <span className="flex-1 text-xs text-zinc-600">
                      A study that is no longer there.
                    </span>
                  )}
                  {editing && (
                    <button
                      onClick={() => toggle(ref.studyId)}
                      className="shrink-0 text-xs text-zinc-600 hover:text-red-400 transition-colors"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {editing ? (
                  <input
                    value={ref.note ?? ''}
                    onChange={event => setNote(ref.studyId, event.target.value)}
                    placeholder="How they connect — trading the last rooks leads to it"
                    className={`${INPUT} text-xs`}
                  />
                ) : (
                  ref.note && <p className="text-xs text-zinc-500">{ref.note}</p>
                )}
              </div>
            )
          })}
        </div>
      )}

      {editing && (
        <LinkPicker
          items={data.studies
            .filter(entry => entry.id !== data.studyId)
            .map(entry => ({
              id: entry.id,
              label: entry.name,
              meta: [
                orderedStudyTags(entry.tags, data.vocabulary)
                  .map(tag => studyTagName(tag, data.vocabulary))
                  .join(' · '),
                entry.description,
              ]
                .filter(Boolean)
                .join(' — '),
            }))}
          selected={refs.map(ref => ref.studyId)}
          onToggle={toggle}
          addLabel="+ Link another study"
          placeholder="Find a study"
          empty="This is your only study so far."
        />
      )}
    </>
  )
}

/* ------------------------------------------------------------------ exercises */

/** How far through a sheet you are, in the guides page's words. */
function solvedOf(guide: ExerciseGuide): string {
  const { solved, total } = guideProgress(guide)
  return total === 0 ? 'no positions yet' : `${solved} of ${total} solved`
}

function Exercises({
  section,
  template,
  editing,
  data,
  onChange,
}: {
  section: StudySection
  template: StudySectionTemplate
  editing: boolean
  data: SectionData
  onChange: (update: (current: StudySection) => StudySection) => void
}) {
  const ids = section.guideIds ?? []
  const toggle = (id: string) =>
    onChange(current => ({ ...current, guideIds: toggleId(current.guideIds ?? [], id) }))

  return (
    <>
      {ids.length === 0 ? (
        !editing && <p className="text-sm text-zinc-600">{template.hint}</p>
      ) : (
        <div className="flex flex-col divide-y divide-zinc-800 border border-zinc-800 rounded-xl overflow-hidden">
          {ids.map(id => {
            const guide = data.guides.find(entry => entry.id === id)

            return (
              <div
                key={id}
                className="flex items-center gap-3 px-4 py-3 bg-zinc-900 hover:bg-zinc-800 transition-colors"
              >
                {guide ? (
                  <Link
                    href={withFrom(`/guides/${id}`, data.here)}
                    className="flex items-center gap-3 min-w-0 flex-1"
                  >
                    <span className="min-w-0 flex-1 text-sm text-zinc-200 truncate">{guide.name}</span>
                    <span className="shrink-0 text-xs text-zinc-600">{solvedOf(guide)}</span>
                  </Link>
                ) : (
                  <span className="flex-1 text-xs text-zinc-600">
                    An exercise sheet that is no longer there.
                  </span>
                )}
                {editing && (
                  <button
                    onClick={() => toggle(id)}
                    aria-label={`Unlink ${guide?.name ?? 'this sheet'}`}
                    className="shrink-0 text-xs text-zinc-600 hover:text-red-400 transition-colors"
                  >
                    ✕
                  </button>
                )}
              </div>
            )
          })}
        </div>
      )}

      {editing && (
        <LinkPicker
          items={data.guides.map(guide => ({
            id: guide.id,
            label: guide.name,
            meta: [solvedOf(guide), guide.description].filter(Boolean).join(' — '),
          }))}
          selected={ids}
          onToggle={toggle}
          addLabel="+ Link an exercise sheet"
          placeholder="Find a sheet"
          empty="No sheets yet — the exercise guides page is where one starts."
        />
      )}
    </>
  )
}

/* --------------------------------------------------------------- model games */

function Models({
  section,
  template,
  editing,
  data,
  onChange,
}: {
  section: StudySection
  template: StudySectionTemplate
  editing: boolean
  data: SectionData
  onChange: (update: (current: StudySection) => StudySection) => void
}) {
  const refs = section.games ?? []
  const modelsById = new Map(data.models.map(game => [game.id, game]))

  const patch = (gameId: string, next: { ply?: number; note?: string }) =>
    onChange(current => ({
      ...current,
      games: (current.games ?? []).map(ref =>
        ref.gameId === gameId ? { ...ref, ...next, gameId } : ref,
      ),
    }))

  const toggle = (gameId: string) =>
    onChange(current => {
      const list = current.games ?? []
      if (list.some(ref => ref.gameId === gameId)) {
        return { ...current, games: list.filter(ref => ref.gameId !== gameId) }
      }
      const ply = modelsById.get(gameId)?.line.startPly
      return {
        ...current,
        games: [...list, { gameId, ...(typeof ply === 'number' ? { ply } : {}) }],
      }
    })

  return (
    <>
      {refs.length === 0 ? (
        !editing && <p className="text-sm text-zinc-600">{template.hint}</p>
      ) : (
        <div className="flex flex-col gap-2">
          {refs.map(ref => {
            const game = modelsById.get(ref.gameId)
            const at = ref.ply ?? game?.line.startPly ?? 0

            return (
              <div
                key={ref.gameId}
                className="border border-zinc-800 rounded-lg px-3 py-2.5 flex flex-col gap-1.5"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  {game ? (
                    <Link
                      href={withFrom(`/models/${ref.gameId}?ply=${at}`, data.here)}
                      className="min-w-0 flex-1 flex flex-col"
                    >
                      <span className="text-sm text-zinc-200 truncate">{modelGameLabel(game)}</span>
                      <span className="text-[11px] text-zinc-600 truncate">
                        {modelGameMeta(game)}
                        {modelGameMeta(game) && ' · '}
                        opens on {plyLabel(game, at)}
                      </span>
                    </Link>
                  ) : (
                    <span className="flex-1 text-xs text-zinc-600">
                      A model game that is no longer there.
                    </span>
                  )}

                  {editing && (
                    <>
                      {/*
                        Cleared means "wherever the game itself opens", which is not the
                        same thing as ply 0.
                      */}
                      <input
                        value={ref.ply ?? ''}
                        onChange={event => {
                          const ply = Number(event.target.value)
                          patch(ref.gameId, {
                            ply:
                              event.target.value.trim().length > 0 && Number.isFinite(ply)
                                ? ply
                                : undefined,
                          })
                        }}
                        inputMode="numeric"
                        title="Which half-move the board opens on. Empty uses the game's own."
                        placeholder="ply"
                        className={`${INPUT} w-16 text-xs shrink-0`}
                      />
                      <button
                        onClick={() => toggle(ref.gameId)}
                        className="shrink-0 text-xs text-zinc-600 hover:text-red-400 transition-colors"
                      >
                        ✕
                      </button>
                    </>
                  )}
                </div>

                {editing ? (
                  <input
                    value={ref.note ?? ''}
                    onChange={event => patch(ref.gameId, { note: event.target.value })}
                    placeholder="Why it is here — the model treatment with the knight on e5"
                    className={`${INPUT} text-xs`}
                  />
                ) : (
                  ref.note && <p className="text-xs text-zinc-500">{ref.note}</p>
                )}
              </div>
            )
          })}
        </div>
      )}

      {editing && (
        <LinkPicker
          items={sortModelGames(data.models).map(game => ({
            id: game.id,
            label: modelGameLabel(game),
            meta: [modelGameMeta(game), game.description].filter(Boolean).join(' — '),
          }))}
          selected={refs.map(ref => ref.gameId)}
          onToggle={toggle}
          addLabel="+ Cite a model game"
          placeholder="Find a game"
          empty="Nothing brought in yet — the model games page is where one starts."
        />
      )}
    </>
  )
}

/* ---------------------------------------------------------------------- links */

/**
 * Links out, as cards or as boards.
 *
 * `embed` is the template's own option, and it is the whole difference between the two
 * link sections the fixed page had: a reference is something you go away and read, which
 * an iframe would only take over the page to show you, where a line study is the moves
 * themselves and the point of naming it here is to play a variation without leaving.
 *
 * `StudyLinks` wants to know which half of a list is its own, because on a fixed study
 * one array held both. Here a section holds its own links, so the answer is set from
 * `embed` rather than asked for.
 */
function Links({
  section,
  template,
  editing,
  onChange,
}: {
  section: StudySection
  template: StudySectionTemplate
  editing: boolean
  onChange: (update: (current: StudySection) => StudySection) => void
}) {
  const where: StudyLinkSectionId = template.embed ? 'lines' : 'references'
  const links: StudyLink[] = (section.links ?? []).map(link => ({ ...link, section: where }))

  return (
    <StudyLinks
      links={links}
      section={where}
      editing={editing}
      hint={template.hint}
      placeholder={template.embed ? 'https://lichess.org/study/…' : 'https://…'}
      embed={template.embed ?? false}
      onChange={next => onChange(current => ({ ...current, links: next }))}
    />
  )
}
