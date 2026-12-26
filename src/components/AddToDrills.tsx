'use client'

import { useEffect, useMemo, useState } from 'react'
import Button from '@/components/Button'
import DrillDialog, { type DrillOffer } from '@/components/DrillDialog'
import { drillId } from '@/lib/drill-position'
import { getDrill } from '@/lib/firestore'
import { START_FEN } from '@/lib/movetree'
import { positionAfter } from '@/lib/practice'

/** Puts the position in front of you among the drills, or opens it when it is there already. */
export default function AddToDrills({
  userId,
  startFen = START_FEN,
  line,
  kind = 'default',
  ...about
}: Omit<DrillOffer, 'fen' | 'before'> & {
  userId: string
  startFen?: string
  /** The moves that reach the position, from `startFen`. */
  line: string[]
  kind?: 'default' | 'quiet'
}) {
  const { fen, before, over } = useMemo(() => positionAfter(startFen, line), [startFen, line])
  const id = drillId(fen)
  const [offer, setOffer] = useState<DrillOffer | null>(null)
  const [there, setThere] = useState<Record<string, boolean>>({})

  // this device's copy, so that stepping through a game reads nothing from the server
  useEffect(() => {
    let live = true
    getDrill(userId, id, true)
      .then(drill => live && setThere(now => ({ ...now, [id]: drill !== null })))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [userId, id])

  return (
    <>
      <Button
        kind={kind}
        icon={there[id] ? 'check' : 'plus'}
        disabled={over}
        title={there[id] ? 'Change how this position is drilled' : 'Play this position out in your drills'}
        onClick={() => setOffer({ ...about, fen, before })}
      >
        {there[id] ? 'In your drills' : 'Add to drills'}
      </Button>
      <DrillDialog
        userId={userId}
        offer={offer}
        onClose={() => setOffer(null)}
        onChanged={(changed, drill) => setThere(now => ({ ...now, [changed]: drill !== null }))}
      />
    </>
  )
}
