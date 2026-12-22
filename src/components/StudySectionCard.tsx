'use client'

import type { ComponentProps } from 'react'
import Link from 'next/link'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import ConfirmDelete from '@/components/ConfirmDelete'
import DragHandle from '@/components/DragHandle'
import GameRow from '@/components/GameRow'
import { Field } from '@/components/Label'
import LineBoards from '@/components/LineBoards'
import LineEditor from '@/components/LineEditor'
import LinkPicker from '@/components/LinkPicker'
import Outline from '@/components/Outline'
import OutlineEditor from '@/components/OutlineEditor'
import Panel from '@/components/Section'
import StudyIdeaList from '@/components/StudyIdeaList'
import StudyLinks from '@/components/StudyLinks'
import TagPills from '@/components/TagPills'
import { INPUT, LINK } from '@/components/ui'
import { ResultBar } from '@/components/ui/Figures'
import Icon, { type IconName } from '@/components/ui/Icon'
import { List, ListRow } from '@/components/ui/Library'
import { Notice, Skeleton } from '@/components/ui/States'
import { guideProgress } from '@/lib/exercise'
import { modelGameLabel, modelGameMeta, plyLabel, sortModelGames } from '@/lib/model-game'
import { withFrom } from '@/lib/nav'
import { formatMoves, openingLabel, type RouteStep } from '@/lib/opening'
import { DESCRIPTION_LABEL, describedBy, emptyLine, emptyPositionLine } from '@/lib/pattern'
import type { computeSplit } from '@/lib/stats'
import { RANKS, RANK_LABEL, moveIdeaTo } from '@/lib/study'
import {
  SECTION_KIND_LABEL,
  emptySectionIdea,
  proseText,
  sectionIdeas,
  withProse,
} from '@/lib/study-sections'
import { studiesLeadingTo, toggleId } from '@/lib/studies'
import { orderedStudyTags, studyTagName, type StudyTag } from '@/lib/study-tags'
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
  /** A study from before sections: its lines stay lines rather than becoming one text. */
  fixed: boolean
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
  /** Every opening id this study points at, from all of its openings sections. */
  openingIds: string[]
  /** The tag vocabulary, since a study stores a tag's id and draws its name. */
  vocabulary: StudyTag[]
  /** The pattern vocabulary, for the tags on a linked pattern's row. */
  patternVocabulary: StudyTag[]
}

/**
 * One section of a study. Read, it is part of a document: a heading and what is under it,
 * with a card only round a board. Written, it is a card with its own name and controls.
 *
 * A section whose template is gone is still drawn, since what is in it is prose somebody
 * wrote and a definition deleted elsewhere must not take it with it.
 */
export default function StudySectionCard({
  section,
  template,
  editing,
  split = false,
  data,
  onChange,
  onRemove,
  onEdit,
  handle,
}: {
  section: StudySection
  /** The section as it is set up, or null where the template has been deleted. */
  template: StudySectionTemplate | null
  editing: boolean
  /** Whether a board has the page's width, so what is written on it goes beside it. */
  split?: boolean
  data: SectionData
  onChange: (update: (current: StudySection) => StudySection) => void
  /** Left out for a section the study always has. */
  onRemove?: () => void
  /** Start writing, for a prompt that asks for something only editing can add. */
  onEdit: () => void
  handle?: ComponentProps<typeof DragHandle>
}) {
  const title = section.title?.trim() || template?.title || 'A section that is no longer set up'
  const remove = onRemove && (
    <ConfirmDelete
      label={null}
      title={`Take ${title} off this study`}
      ask={`Take ${title} off this study?`}
      warning="What is written in it goes too, once you save."
      confirm="Take it off"
      onConfirm={onRemove}
    />
  )

  if (!template) {
    return (
      <Panel title={title} actions={editing && remove}>
        <p className="text-sm text-ink-3">
          Its kind of section was deleted. What is in it is still stored: set that kind up again to read
          it, or edit the study and take it off.
        </p>
      </Panel>
    )
  }

  const body = (
    <SectionBody section={section} template={template} editing={editing} split={split} data={data} onChange={onChange} onEdit={onEdit} />
  )

  if (editing) {
    return (
      <Panel
        title={title}
        meta={SECTION_KIND_LABEL[template.kind]}
        actions={
          <>
            {handle && <DragHandle {...handle} />}
            {remove}
          </>
        }
      >
        {!data.fixed && (
          <Field label="Name on this study" hint={`Empty, it is called ${template.title}.`} className="sm:max-w-sm">
            <input
              value={section.title ?? ''}
              onChange={event => {
                const next = event.target.value
                onChange(current => ({ ...current, title: next }))
              }}
              placeholder={template.title}
              className={INPUT}
            />
          </Field>
        )}
        {body}
      </Panel>
    )
  }

  if (template.kind === 'boards') return <Panel title={title}>{body}</Panel>

  return (
    <section className="min-w-0 flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-3 flex-wrap">
        <h2 className="text-lg font-semibold text-ink">{title}</h2>
        {template.kind === 'results' && data.slice.length > 0 && (
          <Link href={`/games?opening=${data.openingIds[0]}`} className={`${LINK} text-sm`}>
            See the games
          </Link>
        )}
      </div>
      {body}
    </section>
  )
}

/** What a section says while there is nothing in it. */
function Hint({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-ink-3">{children}</p>
}

/** The things a section points at: a card in the document, plain rows inside an editing card. */
function Linked({ editing, children }: { editing: boolean; children: React.ReactNode }) {
  return editing ? (
    <div className="-mx-4 nav:-mx-5 border-y border-line divide-y divide-line">{children}</div>
  ) : (
    <List>{children}</List>
  )
}

function LinkedRow({
  icon,
  href,
  title,
  tags,
  sub,
  onRemove,
  children,
}: {
  icon: IconName
  /** Null where what it pointed at has been deleted. */
  href: string | null
  title: React.ReactNode
  tags?: React.ReactNode
  sub?: React.ReactNode
  /** Only while editing. */
  onRemove?: () => void
  /** Its own fields, under it. */
  children?: React.ReactNode
}) {
  const lead = (
    <span className="text-ink-3">
      <Icon name={icon} />
    </span>
  )
  const unlink = onRemove && (
    <Button kind="quiet" icon="close" title="Unlink it" aria-label="Unlink it" onClick={onRemove} />
  )
  return (
    <div>
      {href ? (
        <ListRow href={href} lead={lead} title={title} tags={tags} sub={sub}>
          {unlink}
        </ListRow>
      ) : (
        <div className="flex items-center gap-3 px-4 nav:px-5 py-3 text-sm text-ink-3">
          {lead}
          <span className="flex-1">This was deleted.</span>
          {unlink}
        </div>
      )}
      {children && <div className="px-4 nav:px-5 pb-4 flex gap-3 flex-wrap">{children}</div>}
    </div>
  )
}

interface BodyProps {
  section: StudySection
  template: StudySectionTemplate
  editing: boolean
  split: boolean
  data: SectionData
  onChange: (update: (current: StudySection) => StudySection) => void
  onEdit: () => void
}

function SectionBody(props: BodyProps) {
  const { template, data } = props
  switch (template.kind) {
    case 'prose':
      // columns and ranks need a list to sort lines into; without them it is one text
      return template.sides || template.ranks || data.fixed ? <Prose {...props} /> : <FreeText {...props} />
    case 'text':
      return <FreeText {...props} />
    case 'boards':
      return <Boards {...props} />
    case 'openings':
      return <Openings {...props} />
    case 'results':
      return <Results {...props} />
    case 'patterns':
      return <Patterns {...props} />
    case 'studies':
      return <Studies {...props} />
    case 'exercises':
      return <Exercises {...props} />
    case 'models':
      return <Models {...props} />
    case 'links':
      return <Links {...props} />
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
function Prose({ section, template, editing, onChange }: BodyProps) {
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
      <div className={template.sides ? 'grid nav:grid-cols-2 gap-x-8 gap-y-5' : 'flex flex-col gap-4'}>
        {sides.map(side => (
          <div key={side ?? 'both'} className="flex flex-col gap-4">
            {side && (
              <h3 className="flex items-center gap-2 font-semibold text-ink">
                <ColorDot color={side} />
                {COLOR_LABEL[side]}
              </h3>
            )}

            {ranks.map(rank => {
              const ideas = sectionIdeas(section, side, rank)

              // a sideline nobody has written is not worth a heading of its own, and the
              // prompt is said once per column rather than once per rank
              if (!editing && ideas.every(idea => idea.text.trim().length === 0)) {
                return rank === undefined || rank === 'main' ? (
                  <Hint key={rank ?? 'all'}>{template.hint}</Hint>
                ) : null
              }

              return (
                <div key={rank ?? 'all'} className="flex flex-col gap-2">
                  {rank && (
                    <h4 className="text-sm font-medium text-ink-3">{RANK_LABEL[rank]}</h4>
                  )}
                  <StudyIdeaList
                    ideas={ideas}
                    editing={editing}
                    hint={template.hint}
                    placeholder={placeholder}
                    addLabel="Add a line"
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

function FreeText({ section, template, editing, onChange }: BodyProps) {
  const text = proseText(section)

  if (!editing) {
    return text.trim().length === 0 ? (
      <Hint>{template.hint}</Hint>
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

function Boards({ section, template, editing, split, onChange }: BodyProps) {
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
        !editing && <Hint>{template.hint}</Hint>
      ) : editing ? (
        <div className="flex flex-col gap-6">
          {boards.map((line, index) => (
            <div key={index} className="border-t border-line pt-5">
            <LineEditor
              line={line}
              titlePlaceholder={`Example ${index + 1}`}
              notePlaceholder="What to notice here: the pawn is weak the moment the queens come off"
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
            </div>
          ))}
        </div>
      ) : (
        <LineBoards lines={boards} split={split} />
      )}

      {editing && (
        <div className="flex items-center gap-2 flex-wrap">
          <Button
            kind="default"
            size="sm"
            icon="plus"
            onClick={() => onChange(current => ({ ...current, boards: [...(current.boards ?? []), emptyLine()] }))}
          >
            Add a line
          </Button>
          <Button
            kind="default"
            size="sm"
            icon="plus"
            title="Start from a FEN and play the moves on top of it"
            onClick={() =>
              onChange(current => ({ ...current, boards: [...(current.boards ?? []), emptyPositionLine()] }))
            }
          >
            Add a position
          </Button>
        </div>
      )}
    </>
  )
}

/* ------------------------------------------------------------------- openings */

function Openings({ section, template, editing, data, onChange }: BodyProps) {
  const ids = section.openingIds ?? []
  const toggle = (id: string) =>
    onChange(current => ({ ...current, openingIds: toggleId(current.openingIds ?? [], id) }))

  return (
    <>
      {ids.length === 0 ? (
        !editing && <Hint>{template.hint}</Hint>
      ) : (
        <Linked editing={editing}>
          {ids.map(id => {
            const opening = data.openings.find(entry => entry.id === id)
            return (
              <LinkedRow
                key={id}
                icon="book"
                href={opening ? withFrom(`/openings/${id}`, data.here) : null}
                title={opening?.name}
                tags={opening && <ColorDot color={opening.color} />}
                sub={opening && formatMoves(opening.moves)}
                onRemove={editing ? () => toggle(id) : undefined}
              />
            )
          })}
        </Linked>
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
          addLabel="Link a saved line"
          placeholder="Find a line"
          empty="No saved lines yet. Add one on the Openings page."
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
function Results({ template, editing, data, onEdit }: BodyProps) {
  if (data.openingIds.length === 0) {
    return (
      <Notice
        tone="info"
        action={
          !editing && (
            <Button kind="default" size="sm" onClick={onEdit}>
              Link an opening
            </Button>
          )
        }
      >
        Link an opening to this study and its results show here.
      </Notice>
    )
  }
  if (data.games === null) return <Skeleton rows={3} />
  if (data.slice.length === 0) return <Hint>{template.hint} None have yet.</Hint>
  if (editing) return <Hint>Read off your games. There is nothing to write here.</Hint>

  const rows = [
    { label: 'All', stats: data.split.overall },
    { label: 'As White', stats: data.split.white },
    { label: 'As Black', stats: data.split.black },
  ].filter(row => row.stats.total > 0)

  return (
    <>
      <div className="bg-surface border border-line rounded-card overflow-hidden">
        <table className="tbl">
          <thead>
            <tr>
              <th>Games</th>
              <th className="r">Played</th>
              <th className="w-1/3">Results</th>
              <th className="r">Score</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ label, stats }) => (
              <tr key={label}>
                <td>{label}</td>
                <td className="r">{stats.total}</td>
                <td>
                  <ResultBar wins={stats.wins} draws={stats.draws} losses={stats.losses} />
                </td>
                <td className="r">{stats.score}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <List>
        {data.slice.slice(0, SHOWN_GAMES).map(game => (
          <GameRow
            key={game.id}
            userId={data.userId}
            game={game}
            route={data.routes.get(game.id) ?? []}
            href={withFrom(`/games/${game.id}`, data.here)}
          />
        ))}
      </List>
    </>
  )
}

/* ------------------------------------------------------------------- patterns */

function Patterns({ section, template, editing, data, onChange }: BodyProps) {
  const ids = section.patternIds ?? []
  const toggle = (id: string) =>
    onChange(current => ({ ...current, patternIds: toggleId(current.patternIds ?? [], id) }))

  return (
    <>
      {ids.length === 0 ? (
        !editing && <Hint>{template.hint}</Hint>
      ) : (
        <Linked editing={editing}>
          {ids.map(id => {
            const pattern = data.patterns.find(entry => entry.id === id)
            return (
              <LinkedRow
                key={id}
                icon="puzzle"
                href={pattern ? withFrom(`/patterns/${id}`, data.here) : null}
                title={pattern?.name}
                tags={pattern && <TagPills tags={pattern.tags} vocabulary={data.patternVocabulary} max={3} />}
                // the patterns list's own words, so a row here and a chip there match
                sub={pattern && `Pattern, ${DESCRIPTION_LABEL[describedBy(pattern)].toLowerCase()}`}
                onRemove={editing ? () => toggle(id) : undefined}
              />
            )
          })}
        </Linked>
      )}

      {editing && (
        <LinkPicker
          items={data.patterns.map(pattern => ({
            id: pattern.id,
            label: pattern.name,
            meta: pattern.tags.map(tag => studyTagName(tag, data.patternVocabulary)).join(', '),
          }))}
          selected={ids}
          onToggle={toggle}
          addLabel="Link a pattern"
          placeholder="Find a pattern"
          empty="No patterns yet. Write one on the Patterns page."
        />
      )}
    </>
  )
}

/* -------------------------------------------------------------------- studies */

function Studies({ section, template, editing, data, onChange }: BodyProps) {
  const refs = section.studies ?? []
  const leading = studiesLeadingTo(data.studies, data.studyId)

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
      {refs.length === 0 && leading.length === 0 ? (
        !editing && <Hint>{template.hint}</Hint>
      ) : (
        refs.length > 0 && (
          <Linked editing={editing}>
            {refs.map(ref => {
              const target = data.studies.find(entry => entry.id === ref.studyId)
              return (
                <LinkedRow
                  key={ref.studyId}
                  icon="study"
                  href={target ? withFrom(`/studies/${ref.studyId}`, data.here) : null}
                  title={target?.name}
                  tags={target && <TagPills tags={target.tags} vocabulary={data.vocabulary} max={3} />}
                  sub={!editing && (ref.note || 'Study')}
                  onRemove={editing ? () => toggle(ref.studyId) : undefined}
                >
                  {editing && (
                    <Field label="How they connect" className="flex-1">
                      <input
                        value={ref.note ?? ''}
                        onChange={event => setNote(ref.studyId, event.target.value)}
                        placeholder="Trading the last rooks leads to it"
                        className={INPUT}
                      />
                    </Field>
                  )}
                </LinkedRow>
              )
            })}
          </Linked>
        )
      )}

      {/* the other end of a link, read off the studies that say they run into this one */}
      {leading.length > 0 && (
        <>
          <h3 className="text-sm font-medium text-ink-3">Reached from</h3>
          <Linked editing={editing}>
            {leading.map(({ study, note }) => (
              <LinkedRow
                key={study.id}
                icon="study"
                href={withFrom(`/studies/${study.id}`, data.here)}
                title={study.name}
                sub={note || 'Study'}
              />
            ))}
          </Linked>
        </>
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
                  .join(', '),
                entry.description,
              ]
                .filter(Boolean)
                .join('. '),
            }))}
          selected={refs.map(ref => ref.studyId)}
          onToggle={toggle}
          addLabel="Link another study"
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

function Exercises({ section, template, editing, data, onChange }: BodyProps) {
  const ids = section.guideIds ?? []
  const toggle = (id: string) =>
    onChange(current => ({ ...current, guideIds: toggleId(current.guideIds ?? [], id) }))

  return (
    <>
      {ids.length === 0 ? (
        !editing && <Hint>{template.hint}</Hint>
      ) : (
        <Linked editing={editing}>
          {ids.map(id => {
            const guide = data.guides.find(entry => entry.id === id)
            return (
              <LinkedRow
                key={id}
                icon="sheet"
                href={guide ? withFrom(`/guides/${id}`, data.here) : null}
                title={guide?.name}
                sub={guide && `Exercises, ${solvedOf(guide)}`}
                onRemove={editing ? () => toggle(id) : undefined}
              />
            )
          })}
        </Linked>
      )}

      {editing && (
        <LinkPicker
          items={data.guides.map(guide => ({
            id: guide.id,
            label: guide.name,
            meta: [solvedOf(guide), guide.description].filter(Boolean).join('. '),
          }))}
          selected={ids}
          onToggle={toggle}
          addLabel="Link an exercise sheet"
          placeholder="Find a sheet"
          empty="No sheets yet. Add one on the Exercises page."
        />
      )}
    </>
  )
}

/* --------------------------------------------------------------- model games */

function Models({ section, template, editing, data, onChange }: BodyProps) {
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
        !editing && <Hint>{template.hint}</Hint>
      ) : (
        <Linked editing={editing}>
          {refs.map(ref => {
            const game = modelsById.get(ref.gameId)
            const at = ref.ply ?? game?.line.startPly ?? 0
            return (
              <LinkedRow
                key={ref.gameId}
                icon="crown"
                href={game ? withFrom(`/models/${ref.gameId}?ply=${at}`, data.here) : null}
                title={game && modelGameLabel(game)}
                sub={
                  game && (
                    <>
                      {modelGameMeta(game) || 'Model game'}, opens at {plyLabel(game, at)}
                      {!editing && ref.note && <span className="block text-ink-2">{ref.note}</span>}
                    </>
                  )
                }
                onRemove={editing ? () => toggle(ref.gameId) : undefined}
              >
                {editing && (
                  <>
                    <Field label="Why it is here" className="flex-1 basis-56">
                      <input
                        value={ref.note ?? ''}
                        onChange={event => patch(ref.gameId, { note: event.target.value })}
                        placeholder="The model treatment, with the knight on e5"
                        className={INPUT}
                      />
                    </Field>
                    {/* cleared means wherever the game itself opens, which is not ply 0 */}
                    <Field label="Opens at half-move" className="w-40">
                      <input
                        value={ref.ply ?? ''}
                        onChange={event => {
                          const ply = Number(event.target.value)
                          patch(ref.gameId, {
                            ply: event.target.value.trim().length > 0 && Number.isFinite(ply) ? ply : undefined,
                          })
                        }}
                        inputMode="numeric"
                        placeholder="As the game"
                        className={INPUT}
                      />
                    </Field>
                  </>
                )}
              </LinkedRow>
            )
          })}
        </Linked>
      )}

      {editing && (
        <LinkPicker
          items={sortModelGames(data.models).map(game => ({
            id: game.id,
            label: modelGameLabel(game),
            meta: [modelGameMeta(game), game.description].filter(Boolean).join('. '),
          }))}
          selected={refs.map(ref => ref.gameId)}
          onToggle={toggle}
          addLabel="Cite a model game"
          placeholder="Find a game"
          empty="No model games yet. Add one on the Model games page."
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
function Links({ section, template, editing, onChange }: BodyProps) {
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
