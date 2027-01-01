'use client'

import { Fragment, Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import { PlanRatingStat } from '@/components/PlanRatings'
import PlanFocusNote from '@/components/PlanFocusNote'
import PlanBrief from '@/components/PlanBrief'
import PlanRecap from '@/components/PlanRecap'
import type { DaySave } from '@/components/PlanDayCard'
import PlanTemplateCard from '@/components/PlanTemplateCard'
import PlanWeekCard from '@/components/PlanWeekCard'
import ConfirmDelete from '@/components/ConfirmDelete'
import Panel from '@/components/Section'
import { Progress, Stat, StatRow } from '@/components/ui/Figures'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import Tabs from '@/components/ui/Tabs'
import Tag from '@/components/ui/Tag'
import { deletePlan, getGames, getOpenings, getPlans, getRatingHistory, updatePlan } from '@/lib/firestore'
import GameRow from '@/components/GameRow'
import { withFrom } from '@/lib/nav'
import { buildOpeningTree, gamePositionKeys, openingRoute, routeSteps } from '@/lib/opening'
import { ratingChanges } from '@/lib/rating-change'
import { clearDraft, planChanged, readDraft, writeDraft } from '@/lib/plan-draft'
import {
  buildWeek,
  dayDate,
  dayChanged,
  MAX_PLAN_WEEKS,
  moveTask,
  normalizePlan,
  planBody,
  planProgress,
  planRange,
  planWithDay,
  planWithTemplate,
  scoreTotals,
  sprintOf,
  templateChanged,
  templateFrom,
  todayPosition,
  weekLabel,
  weekProgress,
  weekRange,
  withSprintFocus,
  type TaskAt,
} from '@/lib/plan'
import { formatRange } from '@/lib/days'
import { planRecap } from '@/lib/plan-recap'
import { useCrumb } from '@/lib/use-crumb'
import { closingRatings, mergeHistory, type RatingHistory } from '@/lib/rating-history'
import { ghostTarget, useTaskDrag } from '@/lib/use-task-drag'
import type { GameRecord, NewStudyPlan, OpeningLine, StudyPlan } from '@/types/chess'
import Button from '@/components/Button'
import DraftBanner from '@/components/DraftBanner'

/** The week to open: the one today falls in, else the first before the plan starts and the last after it. */
function weekToOpen(plan: StudyPlan): number {
  const today = todayPosition(plan)
  if (today) return today.week
  return dayDate(plan, 0, 0) > Date.now() ? 0 : Math.max(0, plan.weeks.length - 1)
}

function PlanBody({ userId, planId }: { userId: string; planId: string }) {
  const router = useRouter()
  // a game opened from a week comes back to that week
  const asked = useSearchParams().get('week')
  const [plan, setPlan] = useState<StudyPlan | null>(null)
  const [games, setGames] = useState<GameRecord[]>([])
  const [openings, setOpenings] = useState<OpeningLine[]>([])
  const [history, setHistory] = useState<RatingHistory>({})
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  /**
   * The plan as Firestore last confirmed it.
   *
   * It is what "unsaved" is measured against, and once a day can be written on its own
   * it is also what that write is built *from*: the server's copy with one day put into
   * it, so nothing else on the device goes with it.
   */
  const [stored, setStored] = useState<NewStudyPlan | null>(null)
  /** What is being written — `plan`, or `week:day` — so two writes cannot overlap. */
  const [saving, setSaving] = useState<string | null>(null)
  /** The day just written, for the word beside its button. */
  const [savedDay, setSavedDay] = useState<string | null>(null)
  /** The week shown at the top, or null until one is asked for. */
  const [pinned, setPinned] = useState<number | null>(() =>
    asked !== null && /^\d+$/.test(asked) ? Number(asked) : null,
  )
  /** Null until you pick: a finished plan opens on its recap and any other on its weeks. */
  const [view, setView] = useState<'recap' | 'weeks' | null>(pinned === null ? null : 'weeks')
  const [templating, setTemplating] = useState(false)
  /** When a draft restored from this device was last edited, or null if there was none. */
  const [restored, setRestored] = useState<number | null>(null)

  /*
    A day's games are drawn by the dashboard's own row, so a game reads the same in both
    places: its clock, its opening route, what it did to your rating, the engine's marks.
    The route is worked out per drawn game, which is only the open days' handful.
  */
  const tree = useMemo(() => buildOpeningTree(openings), [openings])
  const changes = useMemo(() => ratingChanges(games), [games])
  const gameRow = useCallback(
    (game: GameRecord, week: number) => (
      <GameRow
        key={game.id}
        userId={userId}
        game={game}
        route={routeSteps(openingRoute(tree, game, gamePositionKeys(game.moves)))}
        change={changes.get(game.id)}
        href={withFrom(`/games/${game.id}`, `/plans/${planId}?week=${week}`)}
      />
    ),
    [userId, tree, changes, planId],
  )

  useEffect(() => {
    let live = true

    Promise.all([getPlans(userId), getGames(userId), getRatingHistory(userId), getOpenings(userId)])
      .then(([plans, loadedGames, loadedHistory, loadedOpenings]) => {
        if (!live) return
        setOpenings(loadedOpenings)
        const found = plans.find(entry => entry.id === planId) ?? null

        /*
          A draft on this device usually outranks what Firestore has, because it exists
          only where edits were made and not saved. It is restored rather than offered,
          and the page says so and offers to throw it away — being asked a question before
          you can see your own plan is worse.

          Unless another device has saved since it was written. Then it is not newer work,
          it is work that has already been moved past, and restoring it would quietly undo
          whatever the phone did. `updatedAt` is what tells them apart; a plan from before
          that field existed has none, and falls back to the draft winning.
        */
        const draft = found ? readDraft(userId, planId) : null
        const body = found ? planBody(found) : null
        const superseded =
          draft !== null && found?.updatedAt !== undefined && draft.editedAt < found.updatedAt

        if (found && draft && body && !superseded && planChanged(draft.plan, body)) {
          /*
            Through the normaliser, like anything else read off a device. A draft is a
            stored shape and carries whatever shape the screen was using when it was
            written — which bit the moment `template` had to change from a list of lists
            to a list of objects, because Firestore refuses an array inside an array. Put
            into state raw, such a draft would read as having no template at all and the
            week somebody had just typed out would quietly vanish on the next save.
          */
          setPlan(normalizePlan({ ...found, ...draft.plan }))
          setRestored(draft.editedAt)
        } else {
          if (draft) clearDraft(userId, planId)
          setPlan(found)
          setRestored(null)
        }

        if (found) setPinned(current => current ?? weekToOpen(found))
        setStored(body)
        setMissing(found === null)
        setGames(loadedGames)
        // the games on hand laid over what is stored, so a pool the stored history has
        // not caught up on yet (OTB, before the next upload or sync) still reads
        setHistory(mergeHistory(loadedHistory, closingRatings(loadedGames)))
        setError(null)
      })
      .catch(caught => {
        if (!live) return
        setError(errorText(caught, 'Could not load this plan.'))
      })

    return () => {
      live = false
    }
  }, [userId, planId, reload])

  /**
   * An edit changes the screen, and an effect puts it on the device. Nothing else.
   *
   * It used to write the whole plan to Firestore every time, which lost data twice over:
   * each write replaces the document and several in flight are not ordered, so an earlier
   * snapshot could land last and undo the edits after it — and anything not yet sent when
   * the tab was suspended existed only in React state. Saving is a button now.
   *
   * This also removed a ref. Edits still have to compose inside one React batch — three
   * quick clicks on a stepper once landed as one, because each read the plan from its own
   * render — and the fix was a ref carrying the newest plan forward synchronously. The
   * only thing that needed the new value synchronously was the Firestore write, so with
   * that gone a plain updater does it: React applies queued updaters in order against the
   * latest state, which is the composition the ref was standing in for.
   */
  const save = useCallback(
    (update: (current: StudyPlan) => StudyPlan) => {
      setPlan(current => (current ? update(current) : current))
    },
    [],
  )

  /**
   * Picking a task up and putting it down is the page's job, because the page is the
   * smallest thing holding both ends of it: a task dragged out of Sunday and into the
   * Monday below is one edit to two weeks, and neither week knows the other exists.
   *
   * It goes through `save` like every other edit, so it is a draft on the device until
   * the button is pressed, and one `moveTask` away from being undone by hand.
   */
  const moveOne = useCallback(
    (from: TaskAt, to: TaskAt) => save(current => moveTask(current, from, to)),
    [save],
  )
  const drag = useTaskDrag(moveOne)

  const unsaved = plan !== null && stored !== null && planChanged(planBody(plan), stored)

  /**
   * The draft follows the plan rather than being written by each edit, which is what lets
   * the edit be a plain updater. It writes only when there is something to keep: an
   * unchanged plan would otherwise rewrite the draft on every load.
   *
   * It also **clears** it, which is the half a partial save needs: saving the last
   * unsaved day leaves nothing on the device worth restoring, and nobody pressed the
   * button that used to be the only thing that cleared it.
   */
  useEffect(() => {
    if (!plan) return
    if (unsaved) writeDraft(userId, planId, planBody(plan))
    else clearDraft(userId, planId)
  }, [plan, unsaved, userId, planId])

  /** One write, for everything since the last one. */
  async function commit() {
    if (!plan || saving) return

    setSaving('plan')
    setError(null)

    const body = planBody(plan)
    try {
      await updatePlan(userId, planId, body)
      setStored(body)
      setSavedDay(null)
    } catch (caught) {
      setError(errorText(caught, 'Could not save this plan. Your changes are still here.'))
    } finally {
      setSaving(null)
    }
  }

  /**
   * Write one day and leave the rest of the plan unsaved.
   *
   * A plan is filled in a day at a time, over weeks, and on whichever device is to hand.
   * Being made to commit all eighty-four to keep the evening you have just written up is
   * the wrong unit — you either save work you were still in the middle of, or leave the
   * finished day at the mercy of the device. The sheet of exercises already made this
   * trade; this is the same one.
   */
  async function saveDay(week: number, day: number) {
    if (!plan || !stored || saving) return

    const edited = plan.weeks[week]?.days[day]
    const body = edited ? planWithDay(stored, { week, day }, edited) : null
    if (!body) return

    setSaving(`${week}:${day}`)
    setError(null)
    try {
      await updatePlan(userId, planId, body)
      setStored(body)
      setSavedDay(`${week}:${day}`)
    } catch (caught) {
      setError(errorText(caught, 'Could not save that day. Your changes are still here.'))
    } finally {
      setSaving(null)
    }
  }

  /**
   * The template, written by itself.
   *
   * The same bargain a day makes, one level up: a template is what you set up before
   * there is anything to tick, so being made to commit a half-written week of days to
   * keep it is the wrong unit. `planWithTemplate` takes the server's own copy and puts
   * the one field into it, leaving every other edit on the device a draft.
   */
  async function saveTemplate() {
    if (!plan || !stored || saving) return

    const body = planWithTemplate(stored, plan)
    setSaving('template')
    setError(null)
    try {
      await updatePlan(userId, planId, body)
      setStored(body)
      setSavedDay('template')
    } catch (caught) {
      setError(errorText(caught, 'Could not save the template. Your changes are still here.'))
    } finally {
      setSaving(null)
    }
  }

  /**
   * What each day knows about itself. A day in a week the server has never seen is
   * **unsaved but not savable**: the shape of the plan is not a day's to write, so it
   * waits for one press of Save changes and saves on its own after that.
   */
  const daySave: DaySave = {
    unsaved: (week, day) =>
      stored !== null && dayChanged(plan?.weeks[week]?.days[day], stored.weeks[week]?.days[day]),
    savable: (week, day) => Boolean(stored?.weeks[week]?.days[day]),
    saving: (week, day) => saving === `${week}:${day}`,
    justSaved: (week, day) => savedDay === `${week}:${day}`,
    save: saveDay,
  }

  /** Throw the draft away and take what Firestore has. */
  function discard() {
    clearDraft(userId, planId)
    setRestored(null)
    // the word beside a day's button belongs to the copy being replaced
    setSavedDay(null)
    setReload(count => count + 1)
  }

  /**
   * The browser's own warning, for the one exit the draft cannot cover. Closing the tab
   * leaves the draft on disk and it comes back next visit, so this is a courtesy rather
   * than a last line of defence — which is why there is no matching guard on the in-app
   * links: leaving and returning restores the draft.
   */
  useEffect(() => {
    if (!unsaved) return

    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  async function remove() {
    try {
      await deletePlan(userId, planId)
      router.push('/plans')
    } catch (caught) {
      setError(errorText(caught, 'Could not delete that plan.'))
    }
  }

  const crumb = useCrumb({ href: '/plans', label: 'Plans' })

  if (error && plan === null && !missing) {
    return <LoadError message={error} onRetry={() => setReload(n => n + 1)} />
  }

  if (missing) {
    return (
      <EmptyState title="This plan is gone" action={<Button href="/plans">All plans</Button>}>
        It was deleted, or the link is wrong.
      </EmptyState>
    )
  }

  if (!plan) return <Skeleton rows={8} />

  const today = todayPosition(plan)
  // held rather than derived, or finishing the week would swap the card under your hand
  const shown = Math.min(pinned ?? 0, plan.weeks.length - 1)
  const recap = planRecap(plan, games)
  const tab = recap ? (view ?? (recap.over ? 'recap' : 'weeks')) : 'weeks'
  const { done, total } = recap && tab === 'recap' ? recap.progress : planProgress(plan)
  const scores = scoreTotals(plan)

  const week = (index: number, isPinned: boolean) => (
    <PlanWeekCard
      key={index}
      pinned={isPinned}
      plan={plan}
      index={index}
      games={games}
      gameRow={game => gameRow(game, index)}
      today={today}
      history={history}
      drag={drag}
      save={daySave}
      onChange={update =>
        save(current => ({
          ...current,
          weeks: current.weeks.map((entry, i) => (i === index ? update(entry) : entry)),
        }))
      }
      onSprintFocus={focus => save(current => withSprintFocus(current, sprintOf(current, index) ?? 0, focus))}
      onRemove={() =>
        save(current => ({ ...current, weeks: current.weeks.filter((_, i) => i !== index) }))
      }
    />
  )

  return (
    <>
      <PageHeader
        crumb={crumb}
        title={plan.name}
        sub={`${planRange(plan)}, ${plan.weeks.length} ${plan.weeks.length === 1 ? 'week' : 'weeks'}`}
        actions={
          <>
            {unsaved && (
              <Button
                kind="quiet"
                onClick={discard}
                title="Drop everything since the last save and read the plan again"
              >
                Discard changes
              </Button>
            )}
            <Button kind="default" onClick={() => setTemplating(true)}>
              Edit template week
            </Button>
            <Button onClick={commit} disabled={!unsaved || (saving !== null && saving !== 'plan')} busy={saving === 'plan'}>
              {unsaved ? 'Save changes' : 'Saved'}
            </Button>
          </>
        }
      />

      {restored !== null && unsaved && <DraftBanner at={restored} what="plan" discard />}
      {error && <Notice tone="bad">{error}</Notice>}

      <StatRow>
        <Stat value={`${done} of ${total}`} label={tab === 'recap' && !recap?.over ? 'tasks done so far' : 'tasks done'} />
        {today && (
          <Stat value={`${weekLabel(plan.weeks[today.week], today.week)}, day ${today.day + 1}`} label="today" />
        )}
        <PlanRatingStat plan={plan} history={history} />
        {scores.length > 0 && (
          <Stat
            value={`${scores.reduce((sum, score) => sum + score.got, 0)} of ${scores.reduce((sum, score) => sum + score.of, 0)}`}
            label={scores.length === 1 && scores[0].text ? `points on ${scores[0].text}` : 'points scored'}
          />
        )}
      </StatRow>

      {recap && (
        <Tabs
          label="Plan views"
          tabs={[
            { value: 'recap', label: 'Recap' },
            { value: 'weeks', label: 'Weeks' },
          ]}
          value={tab}
          onChange={setView}
        />
      )}

      {recap && tab === 'recap' ? (
        <PlanRecap
          plan={plan}
          recap={recap}
          history={history}
          onWeek={index => {
            setPinned(index)
            setView('weeks')
          }}
          onChange={save}
        />
      ) : (
        <>
          {plan.weeks[shown] && week(shown, true)}

          <Panel
            title="All weeks"
            flush
            actions={
              plan.weeks.length < MAX_PLAN_WEEKS && (
                <Button
                  kind="default"
                  size="sm"
                  icon="plus"
                  onClick={() =>
                    save(current => ({
                      ...current,
                      // a new week asks for whatever the last one asks for
                      weeks: [...current.weeks, buildWeek(templateFrom(current))],
                    }))
                  }
                >
                  Add a week
                </Button>
              )
            }
          >
            <div className="divide-y divide-line">
              {plan.weeks.map((entry, index) => (
                <Fragment key={index}>
                  {plan.sprintWeeks && index % plan.sprintWeeks === 0 && (
                    <SprintHeading plan={plan} sprint={index / plan.sprintWeeks} onChange={save} />
                  )}
                  {index === shown ? (
                    <div className="flex items-center gap-3 px-4 nav:px-5 py-3">
                      <span className="w-4 shrink-0" />
                      <span className="flex-1 min-w-0 flex items-center gap-x-3 gap-y-1 flex-wrap">
                        <span className="font-medium text-ink">{weekLabel(entry, index)}</span>
                        <span className="text-sm text-ink-3">{weekRange(plan, index)}</span>
                        <Tag tone="you">Open above</Tag>
                      </span>
                      <Progress {...weekProgress(plan, index)} />
                    </div>
                  ) : (
                    week(index, false)
                  )}
                </Fragment>
              ))}
            </div>
          </Panel>

          <PlanBrief plan={plan} onChange={save} />
        </>
      )}

      <ConfirmDelete
        label="Delete plan"
        ask={`Delete ${plan.name}?`}
        warning="Every week, note and score in it goes too. This cannot be undone."
        className="self-start"
        onConfirm={remove}
      />

      <PlanTemplateCard
        open={templating}
        onClose={() => setTemplating(false)}
        error={error}
        plan={plan}
        unsaved={stored !== null && templateChanged(plan, stored)}
        saving={saving === 'template'}
        justSaved={savedDay === 'template'}
        onSave={saveTemplate}
        onChange={save}
      />

      {/* what is in hand, following the pointer: `pointer-events-none` because the drop
          target is whatever is under the pointer */}
      {drag.carrying && (
        <div
          {...ghostTarget()}
          className="fixed top-0 left-0 z-50 pointer-events-none max-w-56 truncate rounded-control border border-you bg-surface px-2.5 py-1 text-sm text-ink shadow-[0_18px_50px_#0009]"
        >
          {drag.carrying.label.trim() || 'Something to do'}
        </div>
      )}
    </>
  )
}

export default function PlanPage() {
  const params = useParams<{ id: string }>()

  return (
    <PageShell title="Study plan" tab="Plan" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <PlanBody key={params.id} userId={user.uid} planId={params.id} />
        </Suspense>
      )}
    </PageShell>
  )
}

/** A sprint's name, its dates and how much of it is done, above its weeks. */
function SprintHeading({
  plan,
  sprint,
  onChange,
}: {
  plan: StudyPlan
  sprint: number
  onChange: (update: (current: StudyPlan) => StudyPlan) => void
}) {
  const size = plan.sprintWeeks ?? 1
  const first = sprint * size
  const last = Math.min(plan.weeks.length, first + size) - 1
  const { done, total } = plan.weeks
    .slice(first, last + 1)
    .map((_, at) => weekProgress(plan, first + at))
    .reduce((sum, week) => ({ done: sum.done + week.done, total: sum.total + week.total }), { done: 0, total: 0 })

  return (
    <div className="flex flex-col gap-2 px-4 nav:px-5 py-2.5 bg-inset">
      <div className="flex items-center gap-3">
        <h3 className="text-sm font-semibold text-ink">Sprint {sprint + 1}</h3>
        <span className="text-sm text-ink-3">
          {formatRange(dayDate(plan, first, 0), dayDate(plan, last, Math.max(0, plan.weeks[last].days.length - 1)))}
        </span>
        <span className="ml-auto text-sm text-ink-3">
          {done} of {total}
        </span>
      </div>
      <PlanFocusNote
        books={plan.references}
        of={`sprint ${sprint + 1}`}
        value={plan.sprintFocus?.[sprint]}
        onChange={focus => onChange(current => withSprintFocus(current, sprint, focus))}
      />
    </div>
  )
}
