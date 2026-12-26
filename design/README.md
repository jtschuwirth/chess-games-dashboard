# Redesign: implementation guide

Start here. This folder is the design for the whole site. Nothing in `src/` has been changed.

| File | What it is |
|---|---|
| `README.md` | This guide: rules, component mapping, screen notes, order of work |
| `theme.css` | Tailwind v4 `@theme` block, ready to move into `src/app/globals.css` |
| `tokens.css` | The same values as plain custom properties. The mockups load this one |
| `ui.css` | The component styles behind every mockup. Read it for exact sizes, do not ship it as is |
| `screens/*.html` | 36 linked mockups. Open `screens/home.html` in a browser and click around. They are responsive: narrow the window for the phone layout |
| `screenshots/*.png` | Each screen at 1440px, plus six phone views (`*-phone.png`) |

The mockups set look and layout. Behaviour stays as it is in the app unless this guide says otherwise. `CLAUDE.md` still rules on everything except the decisions listed under **What this changes in CLAUDE.md**: read that section before starting. Results, openings, phases, mistakes and ratings in them are real figures (54 Chess.com rapid games, 18 September to 17 December 2026) with opponents renamed. Plans, studies, practice counts, tag counts and review text are examples.

## What was making it look unfinished

Counted in `src/` before the redesign:

- 268 raw `<button>` elements with their own class strings, against 44 uses of `Button`.
- 634 uses of `text-xs` and 100 of 9 to 11px text.
- 371 uses of `text-zinc-600` and `text-zinc-700`, most of it real information in a grey that fails contrast.
- 13 sections behind a menu button, with emoji for icons, and a home page that only repeats the menu.
- `globals.css` sets `body` to Arial, so the Geist font the layout loads never shows on inherited text.
- The same small helper written several times: `Fact`, `Figure`, `Metric`, `Tally`, `ResultBar`, `Change`, `Field`.

Seen in the running app at 1568 by 749:

- **Dashboard:** the filter panel fills the first screen and part of the second. No result shows until you scroll past it.
- **Learn:** pressing Apply turns the button into "Applied" and nothing else on screen changes. The board is dealt further down the page, out of sight.
- **Game review:** the game's facts, the graph and the engine panel come first. The board starts more than a screen down.
- **Game review:** on an analysed game the brightest button is "Re-analyse at depth 21", the thing you need least.
- **Plan:** every day of the week is open at full height, so a day takes half a screen.
- **Lists:** openings, plans and guides use a narrower page than studies, patterns and daily games, so the layout jumps as you move between them.
- **Dates:** games show `11/16/2026` and plans show `16 Nov`. Use the plan form everywhere.
- **How a game ended:** rows print raw values such as "Normal", "unknown" and "Time forfeit", and the game page says "other". Print the `endingOf` value in words, and nothing when it is not known.

## What this changes in CLAUDE.md

These are decisions `CLAUDE.md` records on purpose. The redesign reverses them. Update the matching note in `CLAUDE.md` in the same change, or leave the old behaviour if you disagree with one.

| `CLAUDE.md` today | Redesign | Why |
|---|---|---|
| Every dashboard panel folds and remembers it | No folding. Three tabs | Folding made up for the page's length |
| Sync is the first panel on the dashboard | Sync sits in the sidebar, on every page | Same reason it moved off the profile: it is where you notice games are missing |
| The menu is a panel off the header, home is a list of sections | Sidebar, and a home page that says what to do next | One press instead of two, and you can see where you are |
| One filter panel, with the rest under More filters | A filter bar and one sheet with Games and Moves tabs | The panel pushed the results off the screen |
| An active filter is a green chip, with removable pills | Blue, and the bar shows each set value. Reset clears all | Green already means won |
| Long thinks are marked cyan in the move list | The duration in grey | The number already says it |
| A reviewed game is a blue pill and depth a violet pill | "Reviewed" is a blue tag. Depth shows only when the analysis is old, in amber | Depth is 21 on every current game |
| Wide tables scroll sideways on a phone | They drop columns | Nothing important is hidden off the edge |
| Delete asks inline | Delete asks in a dialog | Room to say what goes with it |
| The engine's findings come before the board on wide screens | Board first at every width | It is what you came for |
| Uploads and tags are sections of their own | Tabs of Settings | Both are set up once and visited rarely |

Everything else in `CLAUDE.md` stands. The ones easiest to break here:

- On screen a move is a **good move**. It never "holds".
- Games you pasted in are **OTB**.
- Shapes keep their names: kept control, recovered, threw it, never had it, shared.
- Filter chips do not show counts. A chip that matches nothing is disabled, never removed, and stays pressable if it is on. The Endgame row is the one exception. Counts on the chips above a list (All, Lost, Won) stay.
- Practice deals nothing until you press Start practising.
- A miss keeps the answer back until Show answer. A second try is not recorded.
- The engine never appears on a daily game still being played.
- The evaluation bar and lines follow the gear on the board. The mockups show them turned on.
- Entry cards, weeks and days still fold. Only panels lose it.

## Rules

1. **The board is the most colourful thing on the screen.** Everything around it is graphite.
2. **One primary button per view.** It is the light-square cream. Everything else is outlined or quiet.
3. **Each hue has one job.** Blue: selected, focused, or written by you. Violet: said by the engine. Green and red: won and lost, gained and lost. Amber: a `?` or something that needs attention. Cyan, sky, rose, teal and the rest go.
4. **Colour is never the only signal.** Results carry a letter, marks a symbol, changes a sign.
5. **Nothing smaller than 12px, nothing dimmer than `ink-3`.** If text is not worth reading at that size, remove it.
6. **No all-caps labels, no monospace, no emoji, no glyphs as icons** (`⚙ ◆ ✕ ↑ ›`). Moves are set in the text face. Figures use `tabular-nums`.
7. **Labels explain, paragraphs do not.** A caveat about how to read a figure goes behind the small info button beside its heading. It opens on press, so it works on a phone, where a `title` does not.
8. **Actions are buttons, places are links.** A grey word that does something on press becomes a quiet `Button`.
9. **A thing has one name everywhere:** menu, heading, tab title and back link.
10. **Cards do not nest.** Inside a card, divide with a hairline.

## Tokens

Names are in `theme.css`. In Tailwind they read `bg-surface`, `text-ink-2`, `border-line`, `rounded-card`.

| Was | Now |
|---|---|
| `bg-zinc-950` page | `bg-page` |
| `bg-zinc-950` inside inputs and wells | `bg-inset` |
| `bg-zinc-900` cards | `bg-surface` |
| `bg-zinc-800` hover, chips | `bg-raised` |
| `border-zinc-800`, `divide-zinc-800` | `border-line` |
| `border-zinc-700`, `border-zinc-600` on controls | `border-line-strong` |
| `text-zinc-50/100/200` | `text-ink` |
| `text-zinc-300/400` | `text-ink-2` |
| `text-zinc-500/600/700` | `text-ink-3` |
| `bg-zinc-100` button | `bg-action text-action-ink` |
| `emerald-*` on an active filter | `you` |
| `emerald-*` on a win or gain | `win` |
| `red-*`, `rose-*` | `loss`, or `blunder` on a `??` |
| `amber-*` | `mistake` |
| `sky-*` | `you` |
| `violet-*` on the engine | `engine` |
| `violet-*` on a line you played out | `you` |
| `cyan-*` on a long think | `ink-3`, the duration is the mark |

Every ink colour passes 4.5:1 on `page`, `surface` and `raised`.

**Type:** Fira Sans at 400, 500, 600 and 700, loaded with `next/font/google`. Remove Geist, Geist Mono and the Arial line in `body`. Sizes: 12, 13 (tables, controls), 14 (body), 16 (card titles), 20, 26 (page title), 34 (one headline figure per view).

**Shape:** controls 5px, tags 3px, cards 7px. No pills. Shadows only on dialogs, sheets and menus. Controls are 34px high, 40px under 900px wide. Icon-only and board controls are at least 44px on touch.

## Components

Build these first, in `src/components/ui/`, one per file. The class names are the blocks in `ui.css`. See `screens/components.html`.

| Component | Replaces | Notes |
|---|---|---|
| `Button` | `Button`, `BUTTON_OUTLINE`, `NavButton`, `FLICK`, `BUTTON` in `DrillCard`, the emerald Apply buttons, every raw text button | `kind`: primary, default, quiet, danger. `size`: md, lg. `icon`, `busy`, and `href` to render a link. Default is outlined |
| `Icon` | emoji in `nav.ts`, `StepIcon`, inline SVGs, glyphs | One map of 24px stroke paths, `currentColor`. Copy the paths from the mockups |
| `Field`, `Input`, `Select`, `Textarea` | `INPUT*`, `TEXTAREA`, `SELECT`, `Label`, `Caption`, the local `Field`s | Label above, hint below, error in place of the hint |
| `Segmented` | `Segmented` in `FilterPanel` | Exactly one of up to five. More than five: `Select` |
| `Chip` | `Chip` | Any number of many. No counts in filters. Keep `partial`, and `excluded` as "No queen" in red outline. `disabled` when nothing matches |
| `Tag` | `StatusTag`, `TagPills`, `STUDY_KIND_BADGE`, `SECTION_KIND_BADGE`, `STANDING_BADGE`, `ARC_BADGE`, inline pills | `tone`: neutral, you, engine, warn, win, loss. A fact, never pressed. A user-chosen tag colour becomes a dot before the name |
| `Result`, `SideDot`, `Mark`, `Delta` | `RESULT_COLOR/LABEL` copies, `ColorDot`, `markColor` spans, both `Change`s, `formatDelta` spans | W, D or L in a square; the dot; `??` and `?`; signed number |
| `ResultBar`, `Meter`, `DivergingBar` | both `ResultBar`s, `StatBlockCard` bar, plan and guide progress, heat and think bars, Elo bar | One height each |
| `Stat`, `StatRow` | `Metric`, both `Figure`s, `Fact`, `StatBlockCard` figures | Value above, label under it |
| `Card` | `Panel` in `Section`, about 35 hand-written `bg-zinc-900 border ... rounded-xl p-*` boxes | `title`, `meta`, `actions`. No fold control: see below |
| `Table` | `VariationTable`, `EloPanel`, `ThinkPanel`, `ShapePanel`, Learn's "What is sticking", the mistakes list, the games list | Column definitions with `align` and `hideOnPhone`. Sortable headers. No sideways scrolling on a phone |
| `ListRow` | the row markup in openings, studies, patterns, guides, plans, models and daily | Lead, title and tags, second line, trailing slot |
| `LibraryPage` | the page scaffolding of those same seven lists | Heading, one search box, chips, list, empty state |
| `BoardWorkspace` | the board and side-panel layouts of game, learn, exercise, model game, pattern and daily | Board left with player strips, evaluation bar and stepper. Panel right. Stacks under 900px |
| `PageHeader`, `Tabs` | `PageShell` header, `BackLink`, `HomeNav` | Breadcrumb on detail pages, title, one line, actions |
| `AppShell` | `NavMenu`, `HomeNav`, `PageShell` frame | Sidebar from 900px, top bar and five tabs below it |
| `FilterBar`, `FilterSheet` | `FilterPanel`, `FilterFrame`, `MoreFilters`, `MoveFilterRows` | See below |
| `Notice` | `DraftBanner`, `ConfigNotice`, sync messages, loose red and amber lines | One line, one action. `tone`: info, good, warn, bad |
| `EmptyState`, `Skeleton`, `LoadError` | centred grey sentences, page spinners | See `screens/states.html` |
| `Dialog` | `Modal`, `DIALOG_CHOICE`, `ConfirmDelete` | Delete always asks in a dialog and says what goes with it |

Keep `Board`, `PieceSprites`, `MoveTreeBoard` and `MoveList` logic. Only their chrome changes. Keep the piece-set credit (Cburnett, CC BY-SA 3.0).

When a component above exists, delete what it replaces in the same change. A lint rule against `zinc-`, `sky-`, `emerald-` and raw `<button` outside `components/ui` keeps it that way.

## Navigation

`NAV_SECTIONS` stays the single source. Add `group` and `icon` (an `Icon` name), and drop `short` once each section has one name.

| Group | Sections |
|---|---|
| | Home `/` |
| Review | Dashboard `/dashboard`, Games `/games` (new), Mistakes `/mistakes` |
| Train | Practice `/learn`, Patterns `/patterns`, Exercises `/guides`, Plans `/plans` |
| Library | Openings `/openings`, Studies `/studies`, Model games `/models`, Daily games `/daily` |
| Foot | Sync games, last synced, Settings `/settings` (new) |

- Routes keep their paths. Only the names change: Learn is **Practice**, Guides is **Exercises**.
- `/profile`, `/uploads` and `/tags` become tabs of `/settings`. Redirect the old paths and keep their query strings (`/tags?tab=patterns`).
- The sidebar is sticky and full height. The numbers beside a section are things waiting for you, nothing else.
- Phone tabs: Home, Review, Train, Library, More.

## Screens

**Home** (`home`). Replaces the section list. What to do next: positions to practise, games not yet reviewed, today's plan tasks, patterns due, rating. All of it is derived from collections the app already reads. A card with nothing in it is left out. With no games, show the first-visit empty state.

**Dashboard** (`dashboard`, `dashboard-openings`, `dashboard-phases`). Ten stacked panels become three tabs under one filter bar, kept in the address as `?view=openings` and `?view=phases`.
- Overview: results, rating, rating by opening, mistake summary, five recent games.
- By opening: `VariationTable` and `EloPanel` merged into one expandable table. Keep the unsaved-move rows, "Not in a saved opening" and the way back up. The rating column shows only when the slice is one site and one time class. Otherwise put one notice there with the choices that would narrow it.
- Phases and clock: one table with a Decided in / Ended in switch in place of the double-width table. "Moves marked" is marked moves divided by moves played in that phase. Pressing a phase, shape or opening still sets the filter.

**Folding** goes away. It was there because the page was too long. Drop `useFolded` for panels and keep it only for tree rows and review entries.

**Filters** (`filters`, `filters-moves`). The bar shows five filters with their current values. Pressing one opens a small menu. **All filters** opens a sheet with two tabs, Games and Moves, holding every row that exists today: opening tags, Arrived, individual clocks, Ended in, Engine, Shape, Decided in, Review, rating, and all the moves rows. Set filters turn blue. Pieces are words, not glyphs. The sheet's button says how many games it will show. The query string does not change. Practice still waits for a press before it deals. The other pages still update as you choose.

**Games** (`games`). The list from the foot of the dashboard, as its own page with the same filter bar. A game that has not been analysed shows **Analyse** where Review would be, and queued ones show their place. The running queue is a notice above the table.

**Game review** (`game`). Board and moves come first. The evaluation graph sits above the move list, always visible. The panel under it describes the move you are standing on: what it cost, what kind of mistake it was, time spent, and the good moves. That replaces the `EnginePanel` list and the grey line under the board. The review form keeps its four questions, tags, repeats, notes, lines and stars. Uploaded games keep `UploadDetails` behind an Edit details button.

**Mistakes** (`mistakes`). Totals, heatmap, kinds, then the table. The heatmap uses two pale squares so red reads as one scale. `AccuracyPanel` moves to the dashboard (think time is on Phases and clock, centipawn loss belongs on Overview once there is a trend). The `VerdictPanel` "Read more" control becomes a notice above the kinds when moves are unread. The mistake database (`ReviewPanel`) is a second tab, By tag.

**Practice** (`practice-setup`, `practice`, `practice-miss`, `practice-answer`). Choosing and solving are separate screens, so starting visibly starts something. There are still two sources, My games and Exercises. Reviewed, starred and hard to find are filters. While you solve, only the board, the question and the progress show. After an answer: the verdict, the good moves, Next position, then the write-up. `practice-miss` is a miss with the answer held back, `practice-answer` is the same position after Show answer. On a phone, pin the verdict and Next position to the bottom as now.

**Library lists** (`openings`, `studies`, `patterns`, `exercises`, `model-games`, `daily-games`, `plans`). One template. Openings adds the tree and a board preview of the selected line.

**Detail pages.** `study` reads as a document: prose on the page, boards in cards, controls behind Edit. `pattern`, `exercise`, `model-game` and `daily-game` use `BoardWorkspace`. `plan` opens on this week, with a day strip in place of seven open cards. The strip is also where a task is dropped to move it to another day. Each day keeps its own Save, "not done" mark and task scores, and each week its kind. Goals, books, sprints, scores and the template week stay and are reached from this page.

**Settings** (`settings*`). Four tabs. Download your data shows only for accounts in `ADMIN_IDS`.

**Not drawn.** Use the nearest pattern: study section templates and daily move steps (settings tables), the pattern drill and model-game drill (`practice`), the daily post-mortem (`game`), the legacy studies tab (`studies` with a tab), edit forms (`Field` in a card).

## Order of work

Each step leaves the app working and can ship alone.

1. **Theme.** Add `theme.css`, swap the font, replace `zinc` and hue classes using the table above. Add `@source not "../../design";` to `globals.css` so Tailwind does not scan these mockups.
2. **Components.** Build the list above. Swap the old ones out as you go.
3. **Shell.** Sidebar, page header, phone tabs, settings and redirects, Home.
4. **Dashboard, Games and filters.**
5. **Game review and Mistakes.**
6. **Practice.**
7. **Library lists, then detail pages.**
8. **Sweep.** Search for leftover `zinc-`, `text-[`, `uppercase`, `font-mono`, emoji and raw `<button`. Update the Styling lines in `CLAUDE.md`.

## Check before calling a screen done

- Compare with its screenshot at 1440 and at 390 wide. No sideways scrolling.
- Tab through it. Focus is always visible and nothing pressable is skipped.
- One primary button. No text under 12px.
- Empty, loading and failed states come from `EmptyState`, `Skeleton` and `LoadError`.
- Everything the old screen could do is still there.
