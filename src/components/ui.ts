/**
 * The app's form and button looks, once. Every text box and every button here used to
 * spell its own class string, twenty-odd identical copies that only stayed identical by
 * luck; a change to how a field looks is now a change to this file.
 */

const FIELD_BASE =
  'bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-100 outline-none focus:border-zinc-600 placeholder:text-zinc-600'

/** A text box or select at the size of a form. */
export const INPUT = `${FIELD_BASE} px-3 py-2 text-sm`
/** The same box packed tighter, for a row of several. */
export const INPUT_TIGHT = `${FIELD_BASE} px-2.5 py-1.5 text-sm`
/** The small box, for a control inside a list row. */
export const INPUT_SM = `${FIELD_BASE} px-2.5 py-1.5 text-xs`
/** A paragraph box: full width, and you can drag it taller. */
export const TEXTAREA = `w-full ${INPUT} resize-y`
/** One of the answers a dialog offers, full width. */
export const DIALOG_CHOICE =
  'text-left px-4 py-3 rounded-xl border border-zinc-800 bg-zinc-950/60 text-sm font-medium text-zinc-100 hover:border-zinc-600 transition-colors'
/** A secondary action or a way to another page, drawn as a button so it can be found. */
export const BUTTON_OUTLINE =
  'inline-flex items-center px-3 py-1.5 text-xs font-medium border border-zinc-700 text-zinc-200 rounded-lg hover:border-zinc-500 hover:text-white transition-colors'
