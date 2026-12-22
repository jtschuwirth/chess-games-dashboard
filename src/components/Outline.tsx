import { parseOutline } from '@/lib/outline'

/** Free text as it reads: headings, nested bullets, and the line breaks you typed. */
export default function Outline({ text }: { text: string }) {
  return (
    <div className="flex flex-col text-md text-ink-2 leading-relaxed max-w-[64ch]">
      {parseOutline(text).map((line, index) => {
        if (line.kind === 'gap') return <div key={index} className="h-3" />
        if (line.kind === 'heading') {
          return (
            <h3 key={index} className="font-semibold text-ink mt-3 first:mt-0 mb-1">
              {line.text}
            </h3>
          )
        }
        return (
          <div key={index} className="flex gap-2.5 py-0.5" style={{ paddingLeft: `${line.depth * 1.25}rem` }}>
            {line.kind === 'bullet' && (
              <span aria-hidden className={`mt-[0.65em] w-1.5 h-1.5 shrink-0 rounded-full ${line.depth % 2 === 0 ? 'bg-ink-3' : 'border border-ink-3'}`} />
            )}
            <span className="min-w-0 break-words">{line.text}</span>
          </div>
        )
      })}
    </div>
  )
}
