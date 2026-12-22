'use client'

import { useRef } from 'react'
import Button from '@/components/Button'
import { TEXTAREA } from '@/components/ui'
import { continueBullet, indentBullets, toggleLines, type TextEdit } from '@/lib/outline'

/** The box an outline is written in: one text, where Enter and Tab know about bullets. */
export default function OutlineEditor({
  value,
  onChange,
  placeholder,
  label,
}: {
  value: string
  onChange: (next: string) => void
  placeholder: string
  label: string
}) {
  const box = useRef<HTMLTextAreaElement>(null)

  function apply(edit: TextEdit | null): boolean {
    const node = box.current
    if (!node || !edit) return false
    node.focus()
    node.setSelectionRange(edit.start, edit.end)
    // typed in rather than set, which is what keeps Ctrl+Z working; deprecated with no
    // replacement, so a browser that has dropped it gets the plain way
    const typed = document.execCommand(edit.text ? 'insertText' : 'delete', false, edit.text)
    if (!typed) {
      node.setRangeText(edit.text)
      onChange(node.value)
    }
    node.setSelectionRange(edit.from, edit.to)
    return true
  }

  const act = (change: (value: string, from: number, to: number) => TextEdit | null) => {
    const node = box.current
    if (node && !apply(change(node.value, node.selectionStart, node.selectionEnd))) node.focus()
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex gap-1.5 flex-wrap">
        <Button kind="default" size="sm" onClick={() => act((v, a, b) => toggleLines(v, a, b, '# '))}>
          Heading
        </Button>
        <Button kind="default" size="sm" onClick={() => act((v, a, b) => toggleLines(v, a, b, '- '))}>
          List
        </Button>
        <Button kind="default" size="sm" title="Tab" onClick={() => act((v, a, b) => indentBullets(v, a, b, 1))}>
          Indent
        </Button>
        <Button kind="default" size="sm" title="Shift and Tab" onClick={() => act((v, a, b) => indentBullets(v, a, b, -1))}>
          Outdent
        </Button>
      </div>
      <textarea
        ref={box}
        value={value}
        onChange={event => onChange(event.target.value)}
        onKeyDown={event => {
          const { value: text, selectionStart: from, selectionEnd: to } = event.currentTarget
          if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return
          const edit =
            event.key === 'Enter' && !event.shiftKey && from === to
              ? continueBullet(text, from)
              : event.key === 'Tab'
                ? indentBullets(text, from, to, event.shiftKey ? -1 : 1)
                : null
          if (edit) {
            event.preventDefault()
            apply(edit)
          }
        }}
        rows={4}
        placeholder={placeholder}
        aria-label={label}
        className={`${TEXTAREA} leading-relaxed field-sizing-content min-h-24`}
      />
    </div>
  )
}
