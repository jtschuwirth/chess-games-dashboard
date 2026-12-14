/**
 * Maia on a thread of its own, so a move being chosen never stalls the clocks.
 *
 * One message in, one out: a position with the moves that led to it, and the move a
 * player of that rating would make there.
 */
import { Maia3 } from 'maia3-js/web'
import type { MaiaAsk, MaiaReply } from './maia'

const post = (reply: MaiaReply) => self.postMessage(reply)

const maia = new Maia3({
  // the version is the cache key: a new model must not be answered by the old file
  url: '/maia3_5m.onnx?v=0.2.0',
  // the single-threaded build, for the reason Stockfish is: threads need isolation headers
  numThreads: 1,
  onProgress: (loaded, total) => post({ type: 'progress', share: total ? loaded / total : 0 }),
})

const ready = maia.load()
ready.then(
  () => post({ type: 'ready' }),
  error => post({ type: 'failed', message: String(error?.message ?? error) }),
)

self.onmessage = async ({ data }: MessageEvent<MaiaAsk>) => {
  try {
    await ready
    const answer = await maia.predict({
      fen: data.fen,
      priorFens: data.priorFens,
      selfElo: data.level,
      oppoElo: data.level,
      // drawn from what players of this level do, so a second try is a different game,
      // but never from the bottom tenth, where the one-in-a-thousand moves live
      temperature: 1,
      topP: 0.9,
      // its opinion of each candidate is a second search nothing here reads
      topK: 0,
    })
    post({ type: 'move', id: data.id, uci: answer.bestMove })
  } catch (error) {
    post({ type: 'failed', id: data.id, message: String((error as Error)?.message ?? error) })
  }
}
