import type { ButtonHTMLAttributes } from 'react'

const BASE =
  'font-medium bg-zinc-100 text-zinc-900 rounded-lg hover:bg-white transition-colors disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-zinc-100'

const SIZE = {
  sm: 'px-3 py-1.5 text-xs',
  md: 'px-4 py-2 text-sm',
}

/**
 * The app's one primary button: white on the dark page, two sizes. `busy` says
 * `Saving…` (or `busyLabel`) and disables it, which forty buttons each used to spell out.
 */
export default function Button({
  size = 'sm',
  busy = false,
  busyLabel = 'Saving…',
  className,
  disabled,
  children,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  size?: keyof typeof SIZE
  busy?: boolean
  busyLabel?: string
}) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      className={`${SIZE[size]} ${BASE}${className ? ` ${className}` : ''}`}
      {...rest}
    >
      {busy ? busyLabel : children}
    </button>
  )
}
