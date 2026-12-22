import { commentedNodes } from '@/lib/pattern'
import { moveLabel, type MoveTree, type Path } from '@/lib/movetree'

/** Everything written on a line's moves, to read or to jump to. Nothing when nothing is. */
export default function MoveNotes({
  tree,
  path,
  onPath,
}: {
  tree: MoveTree
  path: Path
  onPath: (path: Path) => void
}) {
  const notes = commentedNodes(tree)
  if (notes.length === 0) return null
  const standing = path.join('/')

  return (
    <div className="flex flex-col divide-y divide-line border border-line rounded-control overflow-hidden">
      {notes.map(note => {
        const here = standing === note.path.join('/')
        return (
          <button
            key={note.path.join('/')}
            type="button"
            onClick={() => onPath(note.path)}
            aria-current={here || undefined}
            className={`text-left px-3 py-2 flex flex-col gap-0.5 transition-colors ${
              here ? 'bg-fill-you' : 'hover:bg-raised'
            }`}
          >
            <span className="text-sm font-medium text-ink-2">
              {moveLabel(tree.startFen, note.path.length - 1, note.san, true)}
            </span>
            <span className="text-base text-ink whitespace-pre-wrap">{note.text}</span>
          </button>
        )
      })}
    </div>
  )
}
