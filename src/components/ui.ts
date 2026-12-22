/** The app's field looks, once. A change to how a text box looks is a change to this file. */
const FIELD_BASE =
  'bg-inset border border-line-strong rounded-control text-ink placeholder:text-ink-3 disabled:opacity-45'

/** A text box or select at the size of a form. */
export const INPUT = `${FIELD_BASE} min-h-[34px] max-nav:min-h-10 px-[11px] py-1.5 text-sm`
/** The same box packed tighter, for a row of several. */
export const INPUT_TIGHT = INPUT
/** The small box, for a control inside a list row. */
export const INPUT_SM = `${FIELD_BASE} px-2.5 py-1 text-sm`
/** A paragraph box: full width, and you can drag it taller. */
export const TEXTAREA = `w-full ${INPUT} resize-y`
/** One of the answers a dialog offers, full width. */
export const DIALOG_CHOICE =
  'text-left px-[18px] py-3.5 rounded-control border border-line text-base font-medium text-ink hover:bg-raised hover:border-line-strong transition-colors'
/** A place, written as a link: ink, with a hairline under it. */
export const LINK =
  'text-ink text-sm underline decoration-line-strong underline-offset-3 hover:decoration-ink transition-colors'
