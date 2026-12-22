import Icon, { type IconName } from '@/components/ui/Icon'

const NOTICE: Record<string, { box: string; ink: string; icon: IconName }> = {
  neutral: { box: 'bg-raised', ink: 'text-ink-3', icon: 'info' },
  info: { box: 'bg-fill-you', ink: 'text-you', icon: 'info' },
  good: { box: 'bg-fill-win-soft', ink: 'text-win', icon: 'check' },
  warn: { box: 'bg-fill-mistake', ink: 'text-mistake', icon: 'warning' },
  bad: { box: 'bg-fill-loss-soft', ink: 'text-loss', icon: 'warning' },
}

/** One line, one action. */
export function Notice({
  tone = 'neutral',
  action,
  children,
}: {
  tone?: keyof typeof NOTICE
  action?: React.ReactNode
  children: React.ReactNode
}) {
  const { box, ink, icon } = NOTICE[tone]
  return (
    <div
      role={tone === 'bad' ? 'alert' : 'status'}
      className={`flex items-center gap-3 flex-wrap px-4 py-[11px] rounded-control text-sm text-ink-2 ${box}`}
    >
      <Icon name={icon} size="w-[18px] h-[18px]" className={ink} />
      <div className="flex-[1_1_200px] min-w-0">{children}</div>
      {action && <div className="flex items-center gap-2">{action}</div>}
    </div>
  )
}

/** Nothing here, why, and the way out of it. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string
  children?: React.ReactNode
  action?: React.ReactNode
}) {
  return (
    <div className="flex flex-col items-center text-center gap-2 py-10 px-5">
      <p className="text-md font-semibold text-ink">{title}</p>
      {children && <div className="max-w-[44ch] text-base text-ink-2">{children}</div>}
      {action && <div className="mt-2 flex gap-2 flex-wrap justify-center">{action}</div>}
    </div>
  )
}

/** Rows on their way, in place of a spinner. */
export function Skeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="bg-surface border border-line rounded-card p-5 flex flex-col gap-4 animate-pulse">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <span className="w-6 h-6 rounded-tag bg-raised shrink-0" />
          <span className="flex-1 flex flex-col gap-2">
            <span className="h-3 rounded-tag bg-raised" style={{ width: `${26 + ((i * 7) % 12)}%` }} />
            <span className="h-3 rounded-tag bg-raised" style={{ width: `${44 + ((i * 11) % 14)}%` }} />
          </span>
          <span className="w-10 h-3 rounded-tag bg-raised" />
        </div>
      ))}
    </div>
  )
}
