import { describe, expect, it } from 'vitest'
import { answersTwice, readAll, readChanged, type Mark, type Source } from './changed-reads'

const MIN = 60 * 1000
type Doc = { text: string; at: number | null }
type Docs = Map<string, Doc>

const snap = (docs: Docs, fromCache = false) => ({
  size: docs.size,
  empty: docs.size === 0,
  texts: [...docs].map(([id, doc]) => `${id}:${doc.text}`).sort(),
  docs: [...docs.values()].map(doc => ({
    data: () => (doc.at === null ? {} : { changedAt: { toMillis: () => doc.at as number } }),
  })),
  metadata: { fromCache },
})

/** A device over a shared server, counting the documents it is billed for. */
function device(server: Docs) {
  const cache: Docs = new Map()
  const seen = { billed: 0, offline: false }
  let at: number | null = null
  const mark: Mark = { get: () => at, set: moment => void (at = moment) }
  const take = (keep: (doc: Doc) => boolean) => {
    if (seen.offline) return snap(new Map([...cache].filter(([, doc]) => keep(doc))), true)
    const found = new Map([...server].filter(([, doc]) => keep(doc)))
    seen.billed += Math.max(1, found.size)
    found.forEach((doc, id) => cache.set(id, doc))
    return snap(found)
  }
  const source: Source<ReturnType<typeof snap>> = {
    cached: async () => snap(cache, true),
    all: async () => {
      if (!seen.offline) cache.clear()
      return take(() => true)
    },
    changedSince: async moment => take(doc => doc.at !== null && doc.at > moment),
    count: async () => {
      if (seen.offline) throw new Error('offline')
      seen.billed++
      return server.size
    },
  }
  const write = (id: string, doc: Doc) => {
    server.set(id, doc)
    cache.set(id, doc)
  }
  return { seen, write, all: () => readAll(source, mark), fresh: () => readChanged(source, mark) }
}

describe('reading only what changed', () => {
  // a thousand written before anything was stamped
  const stored = () => new Map(Array.from({ length: 1000 }, (_, i) => [`g${i}`, { text: 'old', at: null } as Doc]))

  it('reads everything once, then only the changes, whoever made them', async () => {
    const server = stored()
    const [laptop, phone] = [device(server), device(server)]
    await laptop.fresh()
    await phone.all()
    expect(laptop.seen.billed).toBe(1000)

    phone.write('g1', { text: 'from the phone', at: 100 * MIN })
    // the laptop's own later write must not hide the phone's earlier one
    laptop.write('g2', { text: 'from the laptop', at: 200 * MIN })
    laptop.seen.billed = 0
    expect((await laptop.fresh()).texts).toContain('g1:from the phone')
    expect(laptop.seen.billed).toBeLessThan(5)

    phone.write('new', { text: 'added', at: 300 * MIN })
    expect((await laptop.fresh()).texts).toContain('new:added')
    laptop.seen.billed = 0
    await laptop.fresh()
    expect(laptop.seen.billed).toBeLessThan(5)
  })

  it('finds a write stamped just before the last one it read', async () => {
    const server = stored()
    const [laptop, phone] = [device(server), device(server)]
    await laptop.all()
    phone.write('a', { text: 'x', at: 100 * MIN })
    await laptop.fresh()
    phone.write('g3', { text: 'late', at: 98 * MIN })
    expect((await laptop.fresh()).texts).toContain('g3:late')
  })

  it('notices a deletion, which leaves nothing to read', async () => {
    const server = stored()
    const laptop = device(server)
    await laptop.all()
    server.delete('g5')
    expect((await laptop.fresh()).size).toBe(999)
  })

  it('answers from the device when offline, and catches up after', async () => {
    const server = stored()
    const [laptop, phone] = [device(server), device(server)]
    await laptop.all()
    laptop.seen.offline = true
    phone.write('g1', { text: 'missed', at: 100 * MIN })
    expect((await laptop.fresh()).size).toBe(1000)
    laptop.seen.offline = false
    expect((await laptop.fresh()).texts).toContain('g1:missed')
  })
})

describe('a read that answers twice', () => {
  it('keeps the fresh answer when the older one is set after it', () => {
    let shown = ''
    const read = answersTwice<string>(value => (shown = value))
    read.first('device')
    expect(shown).toBe('device')
    read.onFresh('server')
    read.first('device')
    expect(shown).toBe('server')
  })
})
