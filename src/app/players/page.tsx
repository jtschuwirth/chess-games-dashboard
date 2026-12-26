'use client'

import { Fragment, Suspense, useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Button from '@/components/Button'
import Chip from '@/components/Chip'
import ColorDot from '@/components/ColorDot'
import PageShell, { LoadError } from '@/components/PageShell'
import PlayerExplorer from '@/components/PlayerExplorer'
import PlayerFetch from '@/components/PlayerFetch'
import PlayerForm from '@/components/PlayerForm'
import TagPills from '@/components/TagPills'
import Library, { List, ListRow } from '@/components/ui/Library'
import Segmented from '@/components/ui/Segmented'
import { Skeleton } from '@/components/ui/States'
import Tag from '@/components/ui/Tag'
import { savePlayer } from '@/lib/firestore'
import { withFrom } from '@/lib/nav'
import { PLAYER_KIND_LABEL, emptyPlayer, isAgainst, linkedLines, sideInModel } from '@/lib/players'
import { computeStats } from '@/lib/stats'
import { offeredStudyTags, studyTagName } from '@/lib/study-tags'
import { usePlayerGames, usePlayers } from '@/lib/use-players'
import { useVocabulary } from '@/lib/use-vocabulary'
import { SOURCE_LABEL, type GameRecord, type ModelGame, type PlayerKind, type PlayerRecord } from '@/types/chess'
import type { OpeningNode } from '@/lib/opening'

type Kind = PlayerKind | 'all'
type View = 'players' | 'openings'

function PlayersBody({ userId }: { userId: string }) {
  const router = useRouter()
  const params = useSearchParams()
  const { players, replace, mine, models, tree, error, load } = usePlayers(userId)
  const [adding, setAdding] = useState(false)
  const vocabulary = useVocabulary(userId, 'players')
  const [text, setText] = useState('')
  const [kind, setKind] = useState<Kind>(() => {
    const raw = params.get('kind')
    return raw === 'opponent' || raw === 'strong' ? raw : 'all'
  })
  const [tags, setTags] = useState<string[]>(() => params.getAll('tag'))
  const [view, setView] = useState<View>(() => (params.get('view') === 'openings' ? 'openings' : 'players'))
  const [fetching, setFetching] = useState(false)

  const query = new URLSearchParams([
    ...(kind === 'all' ? [] : [['kind', kind]]),
    ...tags.map(tag => ['tag', tag]),
    ...(view === 'openings' ? [['view', view]] : []),
  ]).toString()
  const here = `/players${query ? `?${query}` : ''}`
  useEffect(() => {
    window.history.replaceState(null, '', here)
  }, [here])

  const all = useMemo(() => players ?? [], [players])
  const shown = useMemo(() => {
    const needle = text.trim().toLowerCase()
    return all.filter(
      player =>
        (kind === 'all' || player.kind === kind) &&
        tags.every(tag => player.tags.includes(tag)) &&
        [player.name, ...player.aliases, ...player.accounts.map(account => account.username), player.notes]
          .join(' ')
          .toLowerCase()
          .includes(needle),
    )
  }, [all, kind, tags, text])

  return (
    <Library
      title="Players"
      sub="Strong players who play your openings, and the people you may meet at a tournament."
      actions={
        <>
          <Button kind="default" href="/settings?tab=tags&kind=players">
            Manage tags
          </Button>
          <Button kind="default" icon="sync" disabled={!shown.some(player => player.accounts.length > 0)} onClick={() => setFetching(true)}>
            {`Get games for ${shown.length}`}
          </Button>
          <Button icon="plus" onClick={() => setAdding(true)}>
            Add a player
          </Button>
        </>
      }
      search={{ value: text, onChange: setText, placeholder: 'Name, username or note' }}
      filters={
        <>
          <Segmented<View>
            label="What to show"
            value={view}
            onChange={setView}
            options={[
              { value: 'players', label: 'Players' },
              { value: 'openings', label: 'What they play' },
            ]}
          />
          <Segmented<Kind>
            label="Which players"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'all', label: 'All' },
              { value: 'opponent', label: 'Opponents' },
              { value: 'strong', label: 'Strong players' },
            ]}
          />
          {offeredStudyTags(all, vocabulary).map(id => (
            <Chip
              key={id}
              active={tags.includes(id)}
              count={all.filter(player => player.tags.includes(id)).length}
              onClick={() => setTags(picked => (picked.includes(id) ? picked.filter(tag => tag !== id) : [...picked, id]))}
            >
              {studyTagName(id, vocabulary)}
            </Chip>
          ))}
        </>
      }
      error={error}
      onRetry={load}
      loading={players === null}
      count={all.length}
      shown={shown.length}
      onClear={() => {
        setText('')
        setKind('all')
        setTags([])
      }}
      empty={{
        title: 'No players yet',
        text: 'Add someone with their Lichess or Chess.com account, and see what they play in your openings.',
      }}
      before={
        <>
          {adding && (
            <PlayerForm
              userId={userId}
              title="Add a player"
              initial={{ ...emptyPlayer(0), kind: kind === 'strong' ? 'strong' : 'opponent', tags }}
              vocabulary={vocabulary}
              onClose={() => setAdding(false)}
              onSubmit={async player => {
                const id = await savePlayer(userId, { ...player, createdAt: Date.now() })
                router.push(withFrom(`/players/${id}`, here))
              }}
            />
          )}
          {fetching && <PlayerFetch userId={userId} players={shown} onFetched={replace} onClose={() => setFetching(false)} />}
        </>
      }
    >
      {view === 'openings' ? (
        <Group key={kind} userId={userId} players={shown} mine={mine} models={models} tree={tree} kind={kind} from={here} />
      ) : (
        <List>
          {shown.map(player => {
            const met = (mine ?? []).filter(game => isAgainst(player, game))
            const linked = linkedLines(tree, player.openingIds).map(({ node, name }) => {
              const [top, ...rest] = name.split(' › ')
              return { node, top, rest: rest.join(' › ') }
            })
            const cited = (models ?? []).filter(game => sideInModel(player, game)).length
            return (
              <ListRow
                key={player.id}
                href={withFrom(`/players/${player.id}`, here)}
                title={player.name}
                tags={
                  <>
                    {player.kind === 'strong' && <Tag>{PLAYER_KIND_LABEL.strong}</Tag>}
                    <TagPills tags={player.tags} vocabulary={vocabulary} max={4} />
                  </>
                }
                sub={
                  <>
                    {[
                      player.accounts.map(account => `${account.username} on ${SOURCE_LABEL[account.source]}`).join(', ') ||
                        'No account linked',
                      cited > 0 && `${cited} model game${cited === 1 ? '' : 's'}`,
                    ]
                      .filter(Boolean)
                      .join('. ')}
                    {linked.length > 0 && (
                      <span className="grid grid-cols-[10rem_minmax(0,1fr)] max-nav:grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-1 mt-1.5">
                        {linked.map(({ node: { opening }, top, rest }, index) => {
                          const before = linked[index - 1]
                          // The opening is named once, on the first of its lines.
                          const first = before?.top !== top || before.node.opening.color !== opening.color
                          return (
                            <Fragment key={opening.id}>
                              <span className="flex items-baseline gap-1.5">
                                {first && (
                                  <>
                                    <ColorDot color={opening.color} size="w-2 h-2" />
                                    {top}
                                  </>
                                )}
                              </span>
                              <span className="text-ink-2">{rest || 'Every line'}</span>
                            </Fragment>
                          )
                        })}
                      </span>
                    )}
                  </>
                }
              >
                {met.length > 0 && (
                  <span className="text-sm whitespace-nowrap max-nav:hidden">
                    You {Math.round(computeStats(met).score)}% in {met.length}
                  </span>
                )}
                <span className="w-24 text-right text-sm text-ink-3 whitespace-nowrap">
                  {player.games ? `${player.games.count} games` : 'No games yet'}
                </span>
              </ListRow>
            )
          })}
        </List>
      )}
    </Library>
  )
}

/** Everybody the list is showing, read as one opponent. */
function Group({
  userId,
  players,
  mine,
  models,
  tree,
  kind,
  from,
}: {
  userId: string
  players: PlayerRecord[]
  mine: GameRecord[] | null
  models: ModelGame[] | null
  tree: OpeningNode[]
  kind: Kind
  from: string
}) {
  const { games, error } = usePlayerGames(userId, players, mine, models)
  if (error) return <LoadError message={error} />
  if (!games) return <Skeleton rows={6} />
  return <PlayerExplorer userId={userId} games={games} mine={mine ?? []} tree={tree} kind={kind === 'strong' ? 'strong' : 'opponent'} from={from} />
}

export default function PlayersPage() {
  return (
    <PageShell title="Players" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={6} />}>
          <PlayersBody userId={user.uid} />
        </Suspense>
      )}
    </PageShell>
  )
}
