import type { ButtonHTMLAttributes } from 'react'
import Link from 'next/link'
import Icon, { type IconName } from '@/components/ui/Icon'

const BASE =
  'inline-flex items-center justify-center gap-[7px] rounded-control border font-medium whitespace-nowrap transition-colors disabled:opacity-45 disabled:cursor-not-allowed'

const KIND = {
  primary: 'bg-action border-action text-action-ink enabled:hover:bg-action-hover',
  default: 'border-line-strong text-ink enabled:hover:bg-raised',
  quiet: 'border-transparent text-ink-2 enabled:hover:bg-raised enabled:hover:text-ink',
  danger: 'border-line-strong text-loss enabled:hover:bg-raised',
}

const LINK_HOVER = {
  primary: 'hover:bg-action-hover',
  default: 'hover:bg-raised',
  quiet: 'hover:bg-raised hover:text-ink',
  danger: 'hover:bg-raised',
}

const SIZE = {
  sm: 'h-7 max-nav:h-9 px-2.5 text-sm',
  md: 'h-[34px] max-nav:h-10 px-3.5 text-sm',
  lg: 'h-[42px] px-5 text-base',
}

/**
 * The app's one button. A view has one `primary`; everything else is outlined, or `quiet`
 * where the outline would be noise. With `href` it is a link that looks like one, and with
 * an icon and no children it is square, so it needs an `aria-label`.
 */
export default function Button({
  kind = 'primary',
  size = 'md',
  icon,
  busy = false,
  busyLabel = 'Saving…',
  href,
  external = false,
  className = '',
  disabled,
  children,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: keyof typeof KIND
  size?: keyof typeof SIZE
  icon?: IconName
  busy?: boolean
  busyLabel?: string
  href?: string
  /** Opens in a tab of its own. */
  external?: boolean
}) {
  const square = icon && !children ? 'px-0! aspect-square' : ''
  const look = `${BASE} ${KIND[kind]} ${SIZE[size]} ${square} ${className}`
  const inside = (
    <>
      {icon && <Icon name={icon} />}
      {busy ? busyLabel : children}
    </>
  )
  if (href) {
    const label = { title: rest.title, 'aria-label': rest['aria-label'] }
    const to = `${look} ${LINK_HOVER[kind]}`
    return external ? (
      <a href={href} target="_blank" rel="noreferrer" className={to} {...label}>
        {inside}
      </a>
    ) : (
      <Link href={href} className={to} {...label}>
        {inside}
      </Link>
    )
  }
  return (
    <button type={type} disabled={disabled || busy} className={look} {...rest}>
      {inside}
    </button>
  )
}
