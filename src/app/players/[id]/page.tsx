'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import Button from '@/components/Button'
import ColorDot from '@/components/ColorDot'
import ConfirmDelete from '@/components/ConfirmDelete'
import GameRow from '@/components/GameRow'
import LinkPicker from '@/components/LinkPicker'
import PageShell, { LoadError, errorText } from '@/components/PageShell'
import PlayerExplorer from '@/components/PlayerExplorer'
import PlayerFetch from '@/components/PlayerFetch'
import PlayerForm from '@/components/PlayerForm'
import RepertoireLinks from '@/components/RepertoireLinks'
import Panel from '@/components/Section'
import TagPills from '@/components/TagPills'
import { LINK } from '@/components/ui'
import { Stat, StatRow } from '@/components/ui/Figures'
import { ListRow } from '@/components/ui/Library'
import PageHeader from '@/components/ui/PageHeader'
import { EmptyState, Notice, Skeleton } from '@/components/ui/States'
import Tabs from '@/components/ui/Tabs'
import Tag from '@/components/ui/Tag'
import { formatDate } from '@/lib/days'
import { deletePlayer, updatePlayer } from '@/lib/firestore'
import { modelGameLabel, modelGameMeta, sortModelGames } from '@/lib/model-game'
import { withFrom } from '@/lib/nav'
import { openingRoute, routeSteps } from '@/lib/opening'
import { PLAYER_KIND_LABEL, accountUrl, isAgainst, normalizePlayer, sideInModel } from '@/lib/players'
import { ratingChanges } from '@/lib/rating-change'
import { positionKeyMap } from '@/lib/scope'
import { computeStats } from '@/lib/stats'
import { useCrumb } from '@/lib/use-crumb'
import { usePlayerGames, usePlayers } from '@/lib/use-players'
import { useVocabulary } from '@/lib/use-vocabulary'
import { SOURCE_LABEL, type NewPlayer, type PlayerRecord } from '@/types/chess'

type Tab = 'openings' | 'games' | 'models'

function PlayerBody({ userId, playerId }: { userId: string; playerId: string }) {
  const router = useRouter()
  const params = useSearchParams()
  const crumb = useCrumb({ href: '/players', label: 'Players' })
  const { players, replace, mine, models, tree, error, load } = usePlayers(userId)
  // the form can add a tournament, so the names are read again after a save
  const [saves, setSaves] = useState(0)
  const vocabulary = useVocabulary(userId, 'players', saves)
  const [tab, setTab] = useState<Tab>(() => {
    const raw = params.get('tab')
    return raw === 'games' || raw === 'models' ? raw : 'openings'
  })
  const [editing, setEditing] = useState(false)
  const [fetching, setFetching] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const player = players?.find(one => one.id === playerId) ?? null
  const alone = useMemo(() => (player ? [player] : []), [player])
  const { games, error: gamesError } = usePlayerGames(userId, alone, mine, models)

  const here = `/players/${playerId}${tab === 'openings' ? '' : `?tab=${tab}`}`
  const from = params.get('from')
  useEffect(() => {
    window.history.replaceState(null, '', from ? withFrom(here, from) : here)
  }, [here, from])

  const met = useMemo(() => (player ? (mine ?? []).filter(game => isAgainst(player, game)) : []), [player, mine])
  const cited = useMemo(
    () => (player ? sortModelGames((models ?? []).filter(game => sideInModel(player, game))) : []),
    [player, models],
  )
  const changes = useMemo(() => ratingChanges(mine ?? []), [mine])
  const keys = useMemo(() => positionKeyMap(met), [met])

  if (error && !player) return <LoadError message={error} onRetry={load} />
  if (players === null) return <Skeleton rows={8} />
  if (!player) {
    return (
      <>
        <PageHeader title="Player" crumb={crumb} />
        <Panel>
          <EmptyState title="That player is not here" action={<Button href="/players">See your players</Button>}>
            They may have been deleted.
          </EmptyState>
        </Panel>
      </>
    )
  }

  async function save(changed: NewPlayer) {
    await updatePlayer(userId, playerId, changed)
    replace(normalizePlayer({ ...player, ...changed, id: playerId }))
    setSaves(count => count + 1)
  }
  /** Ties a game or an opening to them, or unties it, saving on the press. */
  async function link(field: 'gameIds' | 'modelIds' | 'openingIds', id: string, to: PlayerRecord) {
    setSaveError(null)
    const ids = to[field]
    const changed = { ...to, [field]: ids.includes(id) ? ids.filter(one => one !== id) : [...ids, id] }
    // on screen before it is saved, or a second press while it saves would undo the first
    replace(changed)
    try {
      await updatePlayer(userId, playerId, changed)
    } catch (caught) {
      replace(to)
      setSaveError(errorText(caught, 'Could not save that link.'))
    }
  }

  const score = computeStats(met)

  return (
    <>
      <PageHeader
        crumb={crumb}
        title={player.name}
        tags={
          <>
            <Tag>{PLAYER_KIND_LABEL[player.kind]}</Tag>
            <TagPills tags={player.tags} vocabulary={vocabulary} />
          </>
        }
        sub={
          <span className="text-sm flex gap-x-4 gap-y-1 flex-wrap">
            {player.accounts.map(account => (
              <a key={accountUrl(account)} href={accountUrl(account)} target="_blank" rel="noreferrer" className={LINK}>
                {account.username} on {SOURCE_LABEL[account.source]}
              </a>
            ))}
            {player.accounts.length === 0 && 'No account linked.'}
            {player.games && `${player.games.count} games, last read ${formatDate(player.games.at)}`}
          </span>
        }
        actions={
          <>
            <Button kind="default" icon="edit" onClick={() => setEditing(true)}>
              Edit
            </Button>
            <Button icon="sync" disabled={player.accounts.length === 0} onClick={() => setFetching(true)}>
              Get games
            </Button>
          </>
        }
      />

      {editing && (
        <PlayerForm
          userId={userId}
          title="Edit player"
          initial={player}
          vocabulary={vocabulary}
          onClose={() => setEditing(false)}
          onSubmit={save}
        />
      )}
      {fetching && <PlayerFetch userId={userId} players={alone} onFetched={replace} onClose={() => setFetching(false)} />}

      {player.notes && (
        <Panel title="Notes">
          <p className="text-base whitespace-pre-wrap max-w-[76ch]">{player.notes}</p>
        </Panel>
      )}
      <RepertoireLinks userId={userId} link={{ field: 'playerIds', id: playerId }} />
      {(saveError || gamesError || error) && <Notice tone="bad">{saveError ?? gamesError ?? error}</Notice>}

      <Tabs<Tab>
        label="Player"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'openings', label: 'What they play' },
          { value: 'games', label: 'Your games together', count: met.length },
          { value: 'models', label: 'Model games', count: cited.length },
        ]}
      />

      {tab === 'openings' &&
        (!games ? (
          !gamesError && <Skeleton rows={6} />
        ) : games.length === 0 ? (
          <Panel>
            <EmptyState
              title="No games yet"
              action={
                player.accounts.length > 0 ? (
                  <Button kind="default" icon="sync" onClick={() => setFetching(true)}>
                    Get games
                  </Button>
                ) : (
                  <Button kind="default" icon="edit" onClick={() => setEditing(true)}>
                    Link an account
                  </Button>
                )
              }
            >
              Their online games, your games against them and their model games are all read together here.
            </EmptyState>
          </Panel>
        ) : (
          <PlayerExplorer
            key={player.kind}
            userId={userId}
            games={games}
            mine={mine ?? []}
            tree={tree}
            kind={player.kind}
            from={here}
            linked={player.openingIds}
            onLink={id => link('openingIds', id, player)}
          />
        ))}

      {tab === 'games' && (
        <>
          {met.length > 0 && (
            <StatRow>
              <Stat value={`${score.score}%`} label="Your score" />
              <Stat value={`${score.wins}, ${score.draws}, ${score.losses}`} label="Won, drawn, lost" />
              <Stat value={formatDate(met[0].playedAt)} label="Last game" />
            </StatRow>
          )}
          <Panel title="Your games together" flush>
            {met.length === 0 ? (
              <EmptyState title="No games together yet">
                Games are matched by their accounts, and imported ones by name. Add the spelling a PGN uses under Edit.
              </EmptyState>
            ) : (
              met.map(game => (
                <GameRow
                  key={game.id}
                  userId={userId}
                  game={game}
                  route={routeSteps(openingRoute(tree, game, keys.get(game.id) ?? new Map()))}
                  change={changes.get(game.id)}
                  href={withFrom(`/games/${game.id}`, here)}
                />
              ))
            )}
          </Panel>
          <LinkPicker
            addLabel="Link another game"
            placeholder="Opponent or date"
            empty="No games to pick from."
            selected={player.gameIds}
            onToggle={id => link('gameIds', id, player)}
            // the ones matched by name or account are already here
            items={(mine ?? [])
              .filter(game => player.gameIds.includes(game.id) || !met.includes(game))
              .filter(game => game.source === 'upload' || player.gameIds.includes(game.id))
              .map(game => ({
                id: game.id,
                label: game.opponent,
                meta: [formatDate(game.playedAt), game.openingName].filter(Boolean).join(', '),
                badge: <ColorDot color={game.color} size="w-2.5 h-2.5" />,
              }))}
          />
        </>
      )}

      {tab === 'models' && (
        <>
          <Panel title="Model games" flush>
            {cited.length === 0 ? (
              <EmptyState title="No model games yet">
                Any model game with their name on it shows here. Keep one from What they play with the crown beside it.
              </EmptyState>
            ) : (
              <div className="divide-y divide-line">
                {cited.map(game => (
                  <ListRow
                    key={game.id}
                    href={withFrom(`/models/${game.id}`, here)}
                    lead={<ColorDot color={sideInModel(player, game)!} size="w-2.5 h-2.5" />}
                    title={modelGameLabel(game)}
                    sub={[modelGameMeta(game), game.description].filter(Boolean).join('. ')}
                  />
                ))}
              </div>
            )}
          </Panel>
          <LinkPicker
            addLabel="Link a model game"
            placeholder="Player or event"
            empty="No model games to pick from."
            selected={player.modelIds}
            onToggle={id => link('modelIds', id, player)}
            items={(models ?? [])
              .filter(game => player.modelIds.includes(game.id) || !cited.includes(game))
              .map(game => ({ id: game.id, label: modelGameLabel(game), meta: modelGameMeta(game) }))}
          />
        </>
      )}

      <ConfirmDelete
        label="Delete player"
        ask={`Delete ${player.name}?`}
        warning="Their fetched games go too. Your own games and your model games stay."
        onConfirm={async () => {
          try {
            await deletePlayer(userId, player)
            router.push('/players')
          } catch (caught) {
            setSaveError(errorText(caught, 'Could not delete that player.'))
          }
        }}
        className="self-start"
      />
    </>
  )
}

export default function PlayerPage() {
  const params = useParams<{ id: string }>()
  return (
    <PageShell title="Player" header={false}>
      {user => (
        <Suspense fallback={<Skeleton rows={8} />}>
          <PlayerBody key={params.id} userId={user.uid} playerId={params.id} />
        </Suspense>
      )}
    </PageShell>
  )
}
