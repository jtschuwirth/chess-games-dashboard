import { parseOutline } from '@/lib/outline'

/** Free text as it reads: headings, nested bullets, and the line breaks you typed. */
export default function Outline({ text }: { text: string }) {
  return (
    <div className="flex flex-col text-sm text-zinc-300 leading-relaxed max-w-3xl">
      {parseOutline(text).map((line, index) => {
        if (line.kind === 'gap') return <div key={index} className="h-3" />
        if (line.kind === 'heading') {
          return (
            <h3 key={index} className="text-[15px] font-semibold text-zinc-100 mt-3 first:mt-0 mb-1">
              {line.text}
            </h3>
          )
        }
        return (
          <div key={index} className="flex gap-2.5 py-0.5" style={{ paddingLeft: `${line.depth * 1.25}rem` }}>
            {line.kind === 'bullet' && (
              <span className="text-zinc-500 select-none">{line.depth % 2 === 0 ? '•' : '◦'}</span>
            )}
            <span className="min-w-0 break-words">{line.text}</span>
          </div>
        )
      })}
    </div>
  )
}
