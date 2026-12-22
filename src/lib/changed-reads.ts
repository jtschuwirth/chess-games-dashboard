/**
 * Reading a collection again for the price of what changed in it.
 *
 * A fresh read of the games is billed per game, and nearly all of them are exactly as this
 * device last saw them. Every write to a game or an opening stamps `changedAt`, so a device
 * that remembers how far it has read asks only for what came after.
 */

interface Snapshot {
  size: number
  empty: boolean
  docs: { data(): Record<string, unknown> }[]
  metadata: { fromCache: boolean }
}

/** The four ways a collection is read. Whatever the server returns lands in the cache. */
export interface Source<S extends Snapshot> {
  cached: () => Promise<S>
  all: () => Promise<S>
  changedSince: (moment: number) => Promise<S>
  count: () => Promise<number>
}

/** How far this device has read. Null until it has read the whole collection once. */
export interface Mark {
  get: () => number | null
  set: (moment: number) => void
}

/** Read again behind the mark, for a write stamped just before one that arrived first. */
const OVERLAP = 5 * 60 * 1000

const latest = (snapshot: Snapshot, floor: number) =>
  snapshot.docs.reduce((top, doc) => {
    // null on a write of this device's own that the server has not stamped yet
    const at = doc.data().changedAt as { toMillis(): number } | null | undefined
    return at ? Math.max(top, at.toMillis()) : top
  }, floor)

/** Every document, off the server, leaving the mark where the next read starts. */
export async function readAll<S extends Snapshot>(source: Source<S>, mark: Mark): Promise<S> {
  const snapshot = await source.all()
  // offline the server's answer is the cache's, which proves nothing about the rest
  if (!snapshot.metadata.fromCache) mark.set(latest(snapshot, 0))
  return snapshot
}

/**
 * Brings the cache up to date and reads it.
 *
 * The mark is this device's last read and never the newest stamp in its cache: its own
 * writes are in there too, and starting from one would skip what another device wrote
 * before it. A deleted document has no stamp to find, so the count is what gives it away.
 */
export async function readChanged<S extends Snapshot>(source: Source<S>, mark: Mark): Promise<S> {
  const from = mark.get()
  if (from === null || (await source.cached()).empty) return readAll(source, mark)

  const changed = await source.changedSince(from - OVERLAP)
  // offline: what the device has is the answer, and the mark stays where it was
  if (changed.metadata.fromCache) return source.cached()

  const [snapshot, count] = await Promise.all([source.cached(), source.count()])
  if (snapshot.size !== count) return readAll(source, mark)

  mark.set(latest(changed, from))
  return snapshot
}

/**
 * A state setter for a read that answers twice, awaited beside other reads.
 *
 * The server's answer to one can land before the device's answers to all of them, and
 * setting the older one last would put it back on screen.
 */
export function answersTwice<T>(set: (value: T) => void): {
  first: (value: T) => void
  onFresh: (value: T) => void
} {
  let fresh = false
  return {
    first: value => {
      if (!fresh) set(value)
    },
    onFresh: value => {
      fresh = true
      set(value)
    },
  }
}
