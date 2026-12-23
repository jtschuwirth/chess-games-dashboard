'use client'

import Link from 'next/link'
import PageShell from '@/components/PageShell'
import Panel from '@/components/Section'
import Icon from '@/components/ui/Icon'
import { NAV_GROUPS, NAV_SECTIONS } from '@/lib/nav'
import { useSectionHref } from '@/lib/use-section-href'

/** Every section, for the phone's fifth tab. */
export default function MenuPage() {
  const hrefOf = useSectionHref()
  return (
    <PageShell title="Everything" tab="Menu">
      {() =>
        NAV_GROUPS.map(group => (
          <section key={group} className="flex flex-col gap-2">
            <h2 className="text-sm font-medium text-ink-3">{group}</h2>
            <Panel flush>
              {NAV_SECTIONS.filter(section => section.group === group).map(section => (
                <Link
                  key={section.href}
                  href={hrefOf(section.href)}
                  className="flex items-center gap-3 px-4 py-3 border-t border-line first:border-t-0 text-base font-medium text-ink hover:bg-raised"
                >
                  <Icon name={section.icon} size="w-[18px] h-[18px]" className="text-ink-3" />
                  <span className="flex-1">{section.title}</span>
                  <Icon name="right" className="text-ink-3" />
                </Link>
              ))}
            </Panel>
          </section>
        ))
      }
    </PageShell>
  )
}
