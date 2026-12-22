import Link from 'next/link'
import Icon from '@/components/ui/Icon'

/** Where this page sits, its name, a line about it, and what you can do here. */
export default function PageHeader({
  title,
  crumb,
  trail,
  tags,
  sub,
  actions,
}: {
  title: React.ReactNode
  /** The page above this one. */
  crumb?: { href: string; label: string }
  /** More of where it sits, after the crumb. */
  trail?: React.ReactNode
  tags?: React.ReactNode
  sub?: React.ReactNode
  actions?: React.ReactNode
}) {
  return (
    <header className="flex items-end gap-4 flex-wrap">
      <div className="min-w-0 max-nav:w-full">
        {crumb && (
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 flex-wrap text-sm text-ink-3 mb-1.5">
            <Link href={crumb.href} className="hover:text-ink hover:underline">
              {crumb.label}
            </Link>
            {trail && <Icon name="right" size="w-3 h-3" />}
            {trail}
          </nav>
        )}
        <div className="flex items-center gap-x-3 gap-y-2 flex-wrap">
          <h1 className="text-[23px] nav:text-xl font-semibold text-ink tracking-[-0.01em] min-w-0 break-words">{title}</h1>
          {tags}
        </div>
        {sub && <div className="mt-1 max-w-[76ch] text-base text-ink-2 text-pretty">{sub}</div>}
      </div>
      {actions && <div className="nav:ml-auto max-nav:w-full flex items-center gap-2 flex-wrap">{actions}</div>}
    </header>
  )
}
