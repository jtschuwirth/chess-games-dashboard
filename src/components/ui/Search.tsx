import Icon from '@/components/ui/Icon'
import { INPUT } from '@/components/ui'

export default function Search({
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  value: string
  onChange: (value: string) => void
  placeholder: string
  autoFocus?: boolean
}) {
  return (
    <div className="relative w-full">
      <Icon name="search" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" />
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={event => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`${INPUT} w-full pl-[34px]!`}
      />
    </div>
  )
}
