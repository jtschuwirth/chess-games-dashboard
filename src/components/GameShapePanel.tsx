'use client'

import { ARC_LABEL, ARCS, GAME_NAMES, OFF_BOARD, TEXTURES, TEXTURE_LABEL } from '@/lib/shape'
import Panel from '@/components/Section'
import Info from '@/components/ui/Info'
import { settings } from '@/lib/settings'

/**
 * Where a game's descriptor comes from.
 *
 * It is rendered from the same two tables the code reads, not a prose copy of them, for
 * the reason `TRANSITIONS` has its own screen: an explanation written separately from the
 * rule explains what the rule used to be.
 */
export default function GameShapePanel() {
  const config = settings()
  const level = (config.level / 100).toFixed(2)

  return (
    <>
      <Panel
        title="What a game is called"
        actions={
          <Info label="How a game gets its name">
            <span className="block">
              The result picks the row. The best and worst the position ever was say whether you had
              it and whether you were lost.
            </span>
            <span className="block mt-2">
              The lead changes hands when the evaluation goes from past +{level} to past −{level} or
              back. Dropping back to level is not a change.
            </span>
          </Info>
        }
        flush
      >
        <div className="overflow-x-auto">
          <table className="tbl min-w-[34rem]">
            <thead>
              <tr>
                <th>What happened</th>
                <th>When</th>
                {TEXTURES.map(texture => (
                  <th key={texture}>{TEXTURE_LABEL[texture]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ARCS.map(arc => (
                <tr key={arc}>
                  <th scope="row">{ARC_LABEL[arc]}</th>
                  <td className="text-ink-3">{WHEN[arc]}</td>
                  {TEXTURES.map(texture => (
                    <td key={texture}>{GAME_NAMES[arc][texture]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="When the result went against the board" flush>
        <div className="overflow-x-auto">
          <table className="tbl min-w-[32rem]">
            <thead>
              <tr>
                <th>You got</th>
                <th>The board said</th>
                <th>It ended by</th>
                <th>Called</th>
              </tr>
            </thead>
            <tbody>
              {OFF_BOARD.map((row, index) => (
                <tr key={index}>
                  <td>{row.result}</td>
                  <td>{BOARD_WORD[row.board]}</td>
                  <td className="text-ink-3">{row.endings.length > 0 ? row.endings.join(', ') : 'anything else'}</td>
                  <td className="text-ink">{row.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </>
  )
}

/** When each arc applies, in the order the code asks the questions. */
const WHEN: Record<string, string> = {
  held: 'you won and were never lost',
  recovered: 'you won from a position that was lost',
  threw: 'you lost a game you once had won',
  'never-had-it': 'you lost one you never had won',
  shared: 'it was drawn',
}

/** `board` is from your side, so a board that said loss was sending the point to them. */
const BOARD_WORD: Record<string, string> = {
  win: 'you were winning',
  draw: 'level',
  loss: 'they were winning',
}
