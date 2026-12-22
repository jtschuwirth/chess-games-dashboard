'use client'

import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'

/**
 * A list reordered by dragging a handle, the way a playlist is.
 *
 * The other entries move out of the way as you go, rather than a line marking where the
 * drop would land: the list is rearranged under the pointer while you hold it, so what
 * you see when you let go is what you get. That arrangement is **preview state** and
 * nothing else — the list itself is written once, on the drop, through `onReorder`, so a
 * drag abandoned with Escape leaves nothing behind.
 *
 * The entry being dragged follows the pointer by a transform written straight onto its
 * element, never through state: a drag is forty moves a second and a render per move is
 * the cost the plan page's drag already refused to pay. State changes only when the
 * *order* would change.
 *
 * **Pointer events rather than HTML5 drag and drop**, for the plan page's reason:
 * `dragstart` never fires for a finger. `touch-action: none` on the handle is what stops
 * the browser claiming the gesture as a scroll.
 *
 * The entries are found by attribute, scoped by a `useId` group, so a list nested inside
 * another list's entry — the lines inside a study section, the sections of a study — only
 * ever sees its own. The page scrolls while you hold near an edge, and it scrolls the
 * element that actually scrolls: `PageShell` puts the page in its own column, so the
 * window does not move.
 */
export function useReorder(ids: string[], onReorder: (id: string, to: number) => void) {
  const group = useId()
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null)

  const live = useRef<{
    id: string
    start: string[]
    order: string[]
    y: number
    grab: number
    shift: number
    frame: number
    scroller: HTMLElement
    controller: AbortController
  } | null>(null)

  const entries = useCallback(
    () =>
      [...document.querySelectorAll<HTMLElement>(`[data-reorder="${CSS.escape(group)}"]`)],
    [group],
  )

  const entry = useCallback(
    (id: string) => entries().find(element => element.dataset.reorderId === id) ?? null,
    [entries],
  )

  /** Puts the dragged entry under the pointer, wherever the layout has moved it to. */
  const place = useCallback(() => {
    const state = live.current
    if (!state) return
    const element = entry(state.id)
    if (!element) return
    const natural = element.getBoundingClientRect().top - state.shift
    state.shift = state.y - state.grab - natural
    element.style.transform = `translateY(${state.shift}px)`
  }, [entry])

  /** Where the dragged entry would land: after every other entry whose middle is above the pointer. */
  const rearrange = useCallback(() => {
    const state = live.current
    if (!state) return

    const others = entries().filter(element => element.dataset.reorderId !== state.id)
    let at = 0
    for (const element of others) {
      const rect = element.getBoundingClientRect()
      if (rect.top + rect.height / 2 < state.y) at++
    }

    const order = others.map(element => element.dataset.reorderId ?? '')
    order.splice(at, 0, state.id)
    if (order.join('\n') === state.order.join('\n')) return

    state.order = order
    setDrag({ id: state.id, order })
  }, [entries])

  // after the list has been redrawn in the new order, the entry has moved: put it back
  useLayoutEffect(() => {
    if (drag) place()
  }, [drag, place])

  const finish = useCallback(
    (commit: boolean) => {
      const state = live.current
      if (!state) return
      live.current = null

      cancelAnimationFrame(state.frame)
      state.controller.abort()
      document.body.style.userSelect = ''
      const element = entry(state.id)
      if (element) element.style.transform = ''

      setDrag(null)
      const from = state.start.indexOf(state.id)
      const to = state.order.indexOf(state.id)
      if (commit && from !== to && to >= 0) onReorder(state.id, to)
    },
    [entry, onReorder],
  )

  const begin = useCallback(
    (id: string, event: PointerEvent<HTMLElement>) => {
      if (event.button !== 0 || live.current) return
      const element = entry(id)
      if (!element) return
      event.preventDefault()

      const controller = new AbortController()
      const state = {
        id,
        start: ids,
        order: ids,
        y: event.clientY,
        grab: event.clientY - element.getBoundingClientRect().top,
        shift: 0,
        frame: 0,
        scroller: scrollParent(element),
        controller,
      }
      live.current = state
      document.body.style.userSelect = 'none'
      setDrag({ id, order: ids })

      const { signal } = controller
      window.addEventListener(
        'pointermove',
        move => {
          state.y = move.clientY
          rearrange()
          place()
        },
        { signal },
      )
      window.addEventListener('pointerup', () => finish(true), { signal })
      window.addEventListener('pointercancel', () => finish(false), { signal })
      window.addEventListener(
        'keydown',
        key => {
          if (key.key === 'Escape') finish(false)
        },
        { signal },
      )

      // held near an edge, the page scrolls — the entry you want is usually off screen
      const EDGE = 72
      const tick = () => {
        const bottom = window.innerHeight - EDGE
        const step =
          state.y < EDGE ? -(EDGE - state.y) / 4 : state.y > bottom ? (state.y - bottom) / 4 : 0
        if (step !== 0) {
          state.scroller.scrollBy(0, step)
          rearrange()
          place()
        }
        state.frame = requestAnimationFrame(tick)
      }
      state.frame = requestAnimationFrame(tick)
    },
    [entry, finish, ids, place, rearrange],
  )

  const nudge = useCallback(
    (id: string, event: KeyboardEvent<HTMLElement>) => {
      if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
      const at = ids.indexOf(id)
      const to = at + (event.key === 'ArrowUp' ? -1 : 1)
      if (at >= 0 && to >= 0 && to < ids.length) onReorder(id, to)
    },
    [ids, onReorder],
  )

  return {
    /** The entry being dragged, so it can be drawn lifted. */
    dragging: drag?.id ?? null,

    /** The items in the order to draw them: the preview while a drag is on, as they are otherwise. */
    arrange<T>(items: T[], idOf: (item: T) => string): T[] {
      if (!drag) return items
      const byId = new Map(items.map(item => [idOf(item), item]))
      const ordered = drag.order.flatMap(id => (byId.has(id) ? [byId.get(id) as T] : []))
      // anything added mid-drag is kept rather than vanishing
      return ordered.length === items.length ? ordered : items
    },

    /** Spread on the element that is one entry of the list. */
    item(id: string) {
      return { 'data-reorder': group, 'data-reorder-id': id }
    },

    /** Spread on the handle. */
    handle(id: string) {
      return {
        onPointerDown: (event: PointerEvent<HTMLElement>) => begin(id, event),
        onKeyDown: (event: KeyboardEvent<HTMLElement>) => nudge(id, event),
        'aria-label': 'Drag to reorder, or use the arrow keys',
        title: 'Drag to reorder',
      }
    },
  }
}

/** The nearest ancestor that actually scrolls, or the document's own scroller. */
function scrollParent(element: HTMLElement): HTMLElement {
  for (let node = element.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node)
    if ((overflowY === 'auto' || overflowY === 'scroll') && node.scrollHeight > node.clientHeight) {
      return node
    }
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement
}

/** How an entry looks while it is held. */
export const LIFTED = 'relative z-30 shadow-2xl shadow-black/60 ring-1 ring-ink-3 rounded-control bg-surface'
