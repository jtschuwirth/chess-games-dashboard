import Icon, { type IconName } from '@/components/ui/Icon'

const TONES = {
  neutral: 'bg-raised text-ink-2',
  /** Selected, or written by you. */
  you: 'bg-fill-you text-you',
  engine: 'bg-fill-engine text-engine',
  /** Needs attention, nothing is broken. */
  warn: 'bg-fill-mistake text-mistake',
  win: 'bg-fill-win-soft text-win',
  loss: 'bg-fill-loss-soft text-loss',
} as const

export type TagTone = keyof typeof TONES

/** A fact about a thing, never pressed. `dot` is a tag's own colour, as a background class. */
export default function Tag({
  tone = 'neutral',
  icon,
  dot,
  title,
  children,
}: {
  tone?: TagTone
  icon?: IconName
  dot?: string
  title?: string
  children: React.ReactNode
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-[5px] h-[21px] px-[7px] rounded-tag text-xs whitespace-nowrap shrink-0 ${TONES[tone]}`}
    >
      {icon && <Icon name={icon} size="w-3 h-3" />}
      {dot && <span className={`w-[7px] h-[7px] rounded-full shrink-0 ${dot}`} />}
      {children}
    </span>
  )
}
