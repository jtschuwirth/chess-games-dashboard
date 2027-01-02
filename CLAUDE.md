# Chess Games Dashboard — CLAUDE.md

## Project Overview
A dashboard over your own chess games. The user signs in with Google, links their chess.com and
lichess usernames, syncs recent games into Firestore, saves named opening lines, and reads
win/draw/loss splits for all games or for the games that followed one of those lines. On top
of that record sit the things they write: studies of the openings and structures they play,
the patterns those studies are made of, and the model games showing them played.

## Core User Flow
1. Sign in with Google (`/`)
2. `/profile` — save chess.com / lichess usernames. Syncing lives on the dashboard and
   pasting a PGN in lives at `/uploads`, which also lists what you have brought in and is
   where a game with no clock in its headers is told which one it was played at. The two screens that explain the analysis live here as
   well: the thresholds the move marks are a judgement about, and what a whole game's
   descriptor is read from.
   The words the Mistake database counts are at `/tags`: in groups you name, where renaming
   one renames it on everything carrying it, removing one takes it off them, and moving one
   to another group costs nothing. A tag can be **linked to studies and patterns**: wherever
   it is used, on a mistake, a note or an exercise, they are one press away, and the study
   or pattern has the way back, **Practise**, which opens Learn with that tag already on.
3. `/openings` — paste an opening line, name it, optionally tie it to a colour; a line that
   continues an existing one nests under it as a sub-variation. Saved lines can be edited,
   and one can carry **other ways in**: the move orders that reach the same idea from
   somewhere else, so the Panov is one entry with five routes rather than five entries
   called Panov nested inside each other.
   Each one opens at `/openings/{id}` as **the line and nothing else**: where it sits in
   the repertoire, what it plays, its other ways in, and the lines saved under it. What you
   *know* about it is a study, so the page lists the studies covering this line and starts
   one from it in a press — carrying over anything written on the line before studies
   existed.
   The other half of the section is `/openings/repertoire`: **the exact moves you play**, one
   repertoire as White and one as Black. Import a PGN, pasted or as a file, or play moves on the board and save them,
   comment and draw arrows on any move, link a position to patterns and players, and see what your
   opponents played there that you have no answer to. Every game is read against it: how many
   book moves, and who left it and where, on the game, in the lists and on the dashboard.
4. `/studies` — what you know, written up once and pointed at from everywhere else. A
   study is created **blank**: a name and a line saying what it is for. What it is about
   is **tags** you pick, from a list you keep at `/studies/tags` — renaming one renames
   it on every study carrying it, and removing one takes it off them — and what
   it holds is the **sections** you add to it, so an endgame study carries no empty
   Openings panel and a study that wants two overviews has two.
   A section is its own document, set up at `/studies/templates` (both are top right of
   the studies list): its name, its prompt and the knobs its kind offers, shared by every
   study using it — so rewording one rewords it everywhere, and improving the studies is
   improving a section rather than editing each of them. What a section is *made of* is
   the part that is code: free **text** with headings and lists, **boards**, saved **openings**,
   **your games** there, **patterns**, other **studies**, **exercise sheets**, **model
   games**, or **links**.
   A section can carry **its own name** on a study, so a boards section is called Zugzwang
   there, and a boards section opens with an **explanation** for every example under it: one
   study can hold many concepts, each explained once and shown several times.
   A board is a line pasted in as a PGN or a position pasted in as a FEN, played on the
   same board every other line here uses — branches, a comment on any move, and as many
   boards as the section needs. A studies section carries a note saying which line gets
   there — so the Panov says "after 5…e6 6.Nf3 Be7 7.cxd5" and the isolated-queen's-pawn
   study is one press away instead of being written out inside every opening that reaches
   it. A model game is opened on the move it is cited for. An openings section is what
   lets a your-games section read how those games have gone, off the dashboard's own
   slice rule. Writing is behind an Edit switch, saved by a button, and what is unsaved is
   kept on the device.
   The studies written against the **fixed ten panels** are kept rather than migrated, in
   a Legacy tab of the same list and on the page they were written for.
5. `/models` — games somebody else played, kept to study: paste a PGN and the players, the
   event, the year and the result are read off its headers. Each one is a board with
   variations, a **comment on any move** written as you step through it, and a line saying
   what the game was about — plus where the board opens, set by standing on the move you
   mean. They are reference material rather than your record, so they are their own
   collection and nothing counting your games can see them.
   Each one also opens as a **drill**: from the move it is marked to start on, every move
   of your side is asked for one at a time and theirs are played from the game. A wrong
   guess is shown and the game carries on, so what the record says is *where* a game stops
   being remembered — the moves you keep missing, listed on the game's own page.
6. `/dashboard` — results, openings, clock and rating; what went wrong moved to
   `/mistakes`, which the page links to carrying the slice. Sync games sits at the top, folded, so bringing in new games does not
   mean leaving the page. The Opening dropdown picks "All games", any saved line, or "Not in a saved
   opening" as the last entry; narrow further by site, colour, time format, date window and your
   own rating band — the Control chips list the clocks you have actually played, grouped
   under their class, and the class is a chip of its own that turns all of them on. The
   less used filters sit under **More**, which opens itself when one is set, and the
   heading carries a removable pill per filter. When the slice is one site and one time
   class, **Rating by sub-variation** adds up what each line has done to your rating —
   as deep as a line holds five games — worst first. Read overall / as White / as Black stats, the clock KPI, and the game phase
   analysis, a table of what kind of games these were — which doubles as a filter, since
   clicking a row narrows the slice to it — plus a table breaking the slice down by
   sub-variation. Every game row says how it got where it got — `Caro Kann › Exchange
   Variation → with 4.Nf3`, where the arrow is a move order you did not play into — and
   with a line picked, the **Arrived** chips narrow to the games that played into it or
   the ones that transposed in. The "Ended in" dropdown scopes
   to games that finished in one phase (`?phase=11-15`) and "Decided in" to games that turned for good
   in one (`?decided=16-30`); clicking a phase's *ended* or *decided* count sets the
   same filter, the way clicking a variation row sets the opening. A game the engine has
   never seen carries a control to analyse it right there in the list; press it on several
   and they queue up rather than fighting each other for the one engine.
7. `/mistakes` — what went wrong, under the same filters the games dashboard uses plus
   six of its own: which mark a move carried, which piece moved, which phase of the game
   it was played in, how long you thought before playing it, which band you were standing
   in when you did, and what the position asked for. A heatmap shows
   where on the board they land, and a square on it is a filter — press h4 to read only
   the mistakes that landed there. Under it, the engine's readings, the second pass's
   verdicts, the Mistake database and then every marked move as a row carrying what the
   second pass made of it, each linking to its game.
8. `/games/{id}` — one game: the eval graph and what kind of game it was, folded away at the
   top; a board you can step through, the engine's marks on the move list,
   and your own root-cause analysis of the one to three moves that decided it. A second
   pass over the marked moves says what *kind* of mistake each was — a line missed, a
   won game thrown, an edge mishandled — and any reading can be thrown out. **Play from
   here** takes the position on the board into a game against Maia, a bot that plays like a
   person of the rating you pick, at the clock you pick. Reached from any
   row in the dashboard's game list, which carries the filters along so Back returns to the same
   slice and Next walks it. The Mistake database panel on the dashboard adds up the tags those
   reviews carry; clicking a tag filters the games down to it.
9. `/patterns` — write up the ideas themselves, found rather than scrolled: the same
   filter panel the dashboards use, with rows for the text, the **tags** and how it is
   written up. The tags are a list you keep at `/patterns/tags` — the studies' maintainer,
   one collection along — and they replaced the fixed kinds and motifs. Every row says which description it carries — the four method
   questions as markers, lit where they have been answered, and the points they add up
   to or the word for the basic it has instead, so what is still to take apart is read
   off the list rather than hunted for. One write-up is a name, its tags, the conditions that bring it about and the examples showing it
   — and any of them can be taken apart against the *Pattern Internalisation Essentials*
   method: what each piece is responsible for, what weakness lets the tactic exist, what
   would break it and what it survives.
   An example is a game opened on the move where the idea appears, *or* a position pasted
   as a FEN with the moves played on top of it, for the tactic you have without the game
   it came from. Any move of a line can carry its own comment, and they are listed beside
   the board to read or to jump to. The name becomes a tag in the review form, so a
   mistake can point at the idea you should have played, and its own page lists the games
   where you wanted it. A boundary can also say **why** it breaks or why it survives, and
   that reason is what the drill keeps back. The boundaries you write under 3a and 3b
   become that **drill** at `/patterns/drill`: a change is put in front of you and you say
   whether the pattern still works and why, scheduled so the ones you get wrong come back
   soonest. The board says whose move it is and you can push the pieces around on it to
   work the answer out.
10. `/plans` — a stretch of deliberate practice written down: a name, a start date, and weeks
   of days carrying the same tasks, editable from there. Above the weeks sits a **template
   week**: what each weekday asks for, shown on every day at that position and stored on
   none of them until you touch one — tick, change or mark a task and that day is written
   with the template's tasks as they stand, so a plan is built over the template rather
   than typed out eighty-four times. Count things off — three of five
   puzzles — mark one as **not done** when the evening disappeared, write a note on the
   day, and see the games you played that day beside it. A task can carry a **score**:
   a chip per exercise, as many as the task's count, numbered from the first exercise.
   Each is worth a point unless you say more — a test problem worth 3 scores 0 to 3 —
   and a press walks it from full marks down. The row reads how many are done and the
   points (`12/12` · `25/30`), the wrong ones are read off the chips by number, and the
   plan adds the points up per task and lists every wrong one, for the weeks that review
   them. The plan opens
   on its **goals** and the **books** it works from. A
   task can be picked up by the grip beside it and dropped somewhere else: further up its
   own day, or onto another day entirely, including a folded one and one in another open
   week.
   The plan says what it has been worth — your rating going in against where it stands
   now — and every week says the same over its own seven days, read from the rating
   history with nothing to press. Weeks fold, and more can be added as the plan runs on.
   Editing is local until you press Save, and what you have not saved is kept on the
   device, so closing the tab or switching app does not cost you it. A day can be saved
   **by itself**, the way one exercise of a sheet can: a dot says which days are still
   only on this device, and the day you have just written up goes without taking the rest
   of the week with it.
11. `/guides` — a coach's sheet of positions written up. A guide is a name, a line
   saying what the set trains, and the exercises themselves; an exercise is a diagram
   pasted in as a FEN and the board you solve it on, with variations, a comment on any
   move and a note on the whole thing. Once you have written a solution the card opens on
   the bare position, and **Show solution** brings back the moves, the notes and the tags.
   **Play from here** takes it into a game against Maia. An exercise can carry the **tags**
   your mistakes carry, and the list of sheets finds exercises by them across every sheet.
   Tick one off when you have it, and the sheet says how far through you are. A sheet can also be **starred**, which is how you say that
   this handout and not that chapter is what you want drilled.
12. `/daily` — a game played at three days a move, with the thinking written down as it
   happens. A game is an opponent, a colour and a board you enter the moves on; standing
   in a position where it is your turn, the **move loop** is asked of you step by step.
   The loop is **yours**, written at `/daily/steps`: each step is its own document — the
   question, what goes in the box, the checklist under it, the group it reads under and
   where it sits — so rewording one rewords it on the form, on the method card and in the
   post-mortem's vocabulary at once, with nothing deployed. What stays in code is the six
   kinds of step (a written answer, the **gate**, the **evaluation**, a few named
   **points** judged for one side or the other, a **calculation** — lines written as
   text with sub-variations under them, each marked works or rejected with a reason —
   and a **reminder**, which asks for nothing, like *play the move*) and the two
   branches: in book most of the loop is off, and the steps you marked *only when quiet*
   are asked only where the gate came back no. An account with no loop can start from the
   method the app shipped with — the book pass, Azel Chua's burger in three steps, his five
   evaluation points for a quiet position, the commit pass — and change it from there. The
   loop is on the page, folded, so it can be read while it is being run.
   Once it is over, the **post-mortem** brings it in as an ordinary game, reads the
   engine's own numbers off it and says two things: how far out your estimates were,
   split by whether you called the position quiet, and which moves want explaining —
   the ones the engine marked, and the ones where your read of the position was a whole
   band out. Each of those is filed under the step of the loop that should have caught
   it, and the tally of those steps is on the section itself.
13. `/learn` — the positions from those reviews put back in front of you, one at a time, with the
   answer withheld until you have tried. Everything that decides the deal is **one panel**:
   the dashboard's own filters, then which set you are drilling — `from my reviews`,
   `from my starred moves` or `from every flagged mistake` — then where you stood when
   the move was played, what became of the game, which phase it was played in and the
   mark, then where the engine
   runs. Each panel shows what is on as removable pills, the moves as much as the games.
   The board is the only way to answer; play the move and press
   Answer. Find the move you
   wrote down and the drill plays their reply and asks what you do about it, down the
   whole line you recorded. Once you have answered, the position can be **written up
   from here** — the same four questions, the tags, the line you would play — and
   starred, which is the mark that fills `from my starred moves`. Or played on against
   Maia, with **Play from here**. Two more sources come
   off your coach's sheets rather than
   your games: `from my solved exercises`, once you have ticked them Solved, and `from my
   starred sheets`, the same thing narrowed to the sheets you starred — with what you
   wrote about each move shown only after you have answered. Whichever source, they are
   dealt in a different order every session, with the ones you keep getting right coming
   up rarely.
14. `/players` — other people, kept to prepare from. An **opponent** is somebody you may meet
   at a tournament, a **strong player** is somebody whose games you want to learn from; both
   carry their Lichess and Chess.com accounts, other spellings of their name, notes and
   tags, and a tournament is a tag. **Get games** fetches their recent games. What they play
   is then read against your own saved lines and against any position on the board, for one
   player or for everybody shown, so narrowing to a tournament reads the whole field. Their
   page also holds your games together and the model games they are in, and one of their
   games can be kept as a model game.

## Tech Stack
- **Framework**: Next.js 16 (App Router)
- **Language**: TypeScript
- **Styling**: Tailwind CSS v4, colours as tokens in `src/app/globals.css`
- **Auth + storage**: Firebase Auth (Google) + Firestore, client SDK only
- **Chess logic**: chess.js (PGN parsing, move replay, FEN)
- **Package manager**: yarn

## Project Structure
```
src/
├── app/
│   ├── layout.tsx              # Root layout, wraps AuthProvider
│   ├── page.tsx                # Sign-in, or Home: what to do next
│   ├── menu/page.tsx           # Every section, for a phone
│   ├── settings/page.tsx       # Accounts, import games, analysis, tags
│   ├── profile/page.tsx        # Redirects to settings
│   ├── openings/page.tsx       # Saved opening lines
│   ├── openings/[id]/page.tsx  # One opening: the line, its ways in, the lines under it
│   ├── openings/repertoire/page.tsx # The moves you play, as White and as Black
│   ├── openings/mistakes/page.tsx # Where your games left the repertoire, still to deal with
│   ├── dashboard/page.tsx      # Overview, by opening, phases and clock
│   ├── games/page.tsx          # The game list
│   ├── mistakes/page.tsx       # Every marked move, the heatmap, the tag table
│   ├── games/[id]/page.tsx     # One game: board, moves, your own review
│   ├── studies/page.tsx        # Studies: the finder, the legacy tab, and a blank one
│   ├── studies/[id]/page.tsx   # One study: composed of sections, or the fixed panels
│   ├── studies/templates/page.tsx # The sections a study can be made of
│   ├── models/page.tsx         # Model games: the list, and a pasted PGN
│   ├── models/[id]/page.tsx    # One model game: the board and the commentary
│   ├── models/[id]/drill/page.tsx # Guess the next move, from the marked start
│   ├── patterns/page.tsx       # Thematic patterns: list + create
│   ├── patterns/internalise, patterns/drill # Redirect to learn
│   ├── tags/page.tsx           # Redirects to settings
│   ├── guides/page.tsx         # Exercise guides: list + create
│   ├── guides/[id]/page.tsx    # One sheet: the positions, solved on a board
│   ├── patterns/[id]/page.tsx  # One write-up: the method or the conditions, lines, games
│   ├── uploads/page.tsx        # Redirects to settings
│   ├── plans/page.tsx          # Study plans: list + create
│   ├── plans/[id]/page.tsx     # One plan: weeks, days, tasks, notes, that day's games
│   ├── players/page.tsx        # Players: the list, and what everybody shown plays
│   ├── players/[id]/page.tsx   # One player: what they play, your games, model games
│   ├── daily/page.tsx          # Daily games: the list, and the move loop written out
│   ├── daily/[id]/page.tsx     # One game: the board, and the loop asked move by move
│   ├── daily/steps/page.tsx    # The loop: the steps it is made of, as documents
│   ├── learn/page.tsx          # Practice: mistakes, openings, drills, internalise, exercises, stats
│   └── api/
│       └── export/route.ts     # read-only JSON export, for ADMIN_IDS only
├── components/                 # One file per component, named for what it draws
│   ├── ui/                     # The kit: Figures, Icon, Info, Library, Menu, PageHeader,
│   │                           # RemovableTag, Search, Segmented, States, Tabs, Tag
│   ├── ui.ts                   # field classes and the link look
│   ├── Section.tsx             # Panel and SettingRow, the only two boxes
│   ├── Button, Chip, Modal, FormDialog, ConfirmDelete, Label
│   ├── PageShell, Sidebar      # the frame of every page
│   ├── FilterBar, FilterRow, MoveFilterRows   # every filtering screen
│   └── GameTable, GameRow, OpeningTable       # every list of games or lines
├── context/AuthContext.tsx     # onAuthStateChanged provider + useAuth()
├── lib/
│   ├── firebase.ts             # app/auth/db singletons
│   ├── firebase-admin.ts       # service-account Firestore, export route only
│   ├── export.ts               # builds the /api/export payload
│   ├── dashboard-filters.ts    # dashboard filters <-> query string
│   ├── game-filters.ts         # date / rating / format scope rule, shared with the export
│   ├── scope.ts                # criteria + opening together, shared with the game view
│   ├── review.ts               # review vocabulary, tag counts, queue, line steps
│   ├── drill.ts                # drill cards, the pass rule, what is sticking
│   ├── board.ts                # replay, board squares, SAN parsing for the game view
│   ├── ratings.ts              # reconstructs pre-game ratings, Elo expectation
│   ├── rating-change.ts        # what each game did to your rating, and when it adds up
│   ├── clocks.ts               # per-move time, timeout KPI, phases, mistakes by phase
│   ├── engine.ts               # Stockfish 19 lite in a worker, queued, FEN-cached
│   ├── engine-protocol.ts      # what an evaluation is, shared by both engines
│   ├── server-engine.ts        # the same engine under Node, for the skill's precompute
│   ├── analysis.ts             # move classification and the annotated PGN
│   ├── analysis-queue.ts       # one game at a time, both passes, wherever it was started from
│   ├── bands.ts                # standings, falls, severities — the bottom of the analysis
│   ├── shape.ts                # the shape of a whole game, read off its eval graph
│   ├── settings.ts             # the thresholds the analysis is a judgement about
│   ├── verdict.ts              # the second pass: what kind of mistake a marked move was
│   ├── termination.ts          # one ending vocabulary across the two providers
│   ├── auth.ts                 # signInWithGoogle / signOut
│   ├── firestore.ts            # profile, games, openings CRUD
│   ├── sync.ts                 # what a sync asks each site for, and how far it got
│   ├── changed-reads.ts        # reading a collection again for the price of what changed
│   ├── wait.ts                 # a button that rests between presses, on this device
│   ├── fast-replay.ts          # a stored game's positions without chess.js, for matching
│   ├── opening.ts              # position keys, opening parsing, matching
│   ├── repertoire.ts           # the repertoire as positions: merging, removing, reading a game
│   ├── opening-drill.ts        # the repertoire asked move by move, and what games missed
│   ├── use-repertoire.ts       # both repertoires, and every game read against them
│   ├── study.ts                # a write-up's body: the ideas, the links, the sections
│   ├── studies.ts              # the study document: tags, the links, the panels
│   ├── study-sections.ts       # the section kinds, and the section you set up
│   ├── outline.ts              # free text with headings and nested bullets
│   ├── study-tags.ts           # the words a study is filed under: ids, names, adoption
│   ├── model-game.ts           # a game somebody else played: headers, commentary, plies
│   ├── players.ts              # a player: accounts, whose game is whose, what they play
│   ├── player-fetch.ts         # fetching a player's games from both sites
│   ├── use-players.ts          # the players and their stored games, for a screen
│   ├── model-drill.ts          # guess the next move: the deal, and what is remembered
│   ├── shapes.ts               # circles and arrows on a position, as a PGN writes them
│   ├── movetree.ts             # the branch model: one tree behind every board
│   ├── game-tree.ts            # a game's played moves, variations and proposals as one tree
│   ├── draft.ts                # anything edited and not yet saved, kept on the device
│   ├── pattern.ts              # thematic patterns: kinds, PGN parsing, tag plumbing
│   ├── maia.ts                 # Maia-3, the human-like bot, in a worker of its own
│   ├── practice.ts             # a game against Maia from a position: clocks, endings, tries
│   ├── drill-position.ts       # a position to win or hold: its id, record, filter, the move off patterns
│   ├── training.ts             # the parts of Practice, and the old drill addresses
│   ├── practice-stats.ts       # what your answers in Practice add up to
│   ├── saved-filters.ts        # sets of filters you named, kept as query strings
│   ├── internalise.ts          # the boundary drill: cards off 3a/3b, and when they come back
│   ├── mistakes.ts             # marked moves as rows: the square, the piece, the heatmap
│   ├── endgame.ts              # which ending a position is, by what each side has left
│   ├── exercise.ts             # a coach's sheet: guides, exercises, how far through
│   ├── use-line-editor.ts      # editing a line on a board, cursor held as moves
│   ├── use-task-drag.ts        # a plan task carried from one day to another
│   ├── use-reorder.ts          # a list reordered by dragging a handle, playlist-style
│   ├── reorder.ts              # what a drop means: one entry moved to a new place
│   ├── tags.ts                 # every tag vocabulary: groups, stable ids, names, colours, kinds
│   ├── tag-sources.ts          # per kind of tag: what carries it, counts, the removal cascade
│   ├── use-vocabulary.ts       # one vocabulary, flat and in order, for a screen that names tags
│   ├── upload.ts               # a pasted PGN turned into ordinary game documents
│   ├── accuracy.ts             # centipawn loss over time, mistakes by think time
│   ├── daily.ts                # the move loop: the step document, a log, the stored game
│   ├── daily-review.ts         # a finished game against the engine, filed by step
│   ├── days.ts                 # day keys, the 6am rule, calendar arithmetic
│   ├── plan.ts                 # study plans: weeks, dates, counted tasks, progress
│   ├── plan-draft.ts           # a plan edited and not yet saved, kept on the device
│   ├── rating-history.ts       # daily closing ratings, the tracked pools, series
│   ├── nav.ts                  # the sections, the `from` parameter, what Back says
│   ├── version.ts              # which build this is, from Vercel's commit env var
│   ├── stats.ts                # StatBlock / computeSplit
│   └── providers/              # chesscom.ts, lichess.ts, shared.ts
└── types/chess.ts              # shared types
```

## Redesign: the notes below it overrides
The screens were redrawn from the handoff in `design/`. Nothing stored changed. Where a note
under **Core User Flow** or **Key Decisions** disagrees with this list, this list is what the
app does; the old notes are kept until each one is upheld or removed.

1. **Panels do not fold.** The dashboard is three tabs: Overview, By opening, Phases and
   clock. Replaces *Every dashboard panel folds, and stays folded*.
2. **Sync is in the sidebar on every page**, in a dialog that also holds Refresh, now called
   *Read again*. Home's *Get new games* opens the same one. Replaces *Sync lives where you notice games are missing*.
3. **A sidebar replaces the menu, and Home says what to do next.** On a phone it is a bar at
   the foot and `/menu`. The first breadcrumb is what Back was. Replaces *The menu replaces
   `← Home`* and *The home page scrolls and lays out in two columns*.
4. **The filters are a bar and one sheet** with Games and Moves tabs. Replaces *The filter is
   one table*, *The filter panel says what the slice is before you open it*, *A page's own
   rows are a panel of their own* and *On a phone the filters are somewhere you go*.
5. **What is selected is blue**, and the bar shows each value rather than a row of removable
   pills. Replaces the green chip and the pills.
6. **Long thinks are grey**, not cyan.
7. **Reviewed is a blue tag, and the engine depth shows only when the analysis is old**, in
   amber. Replaces *Status is a tag, findings are a figure* and the violet depth badge.
8. **Tables drop columns on a phone** instead of scrolling sideways.
9. **Delete asks in a dialog**, not inline.
10. **The board comes first at every width**, with the graph, the moves and the current move
    beside it.
    The engine's good moves are behind a button, asked for move by move, so that looking at a
    mistake does not give its answer away.
11. **Imported games and tags are tabs of `/settings`**; `/profile`, `/uploads` and `/tags`
    redirect there. Replaces *Uploads are a section, not a box at the bottom of the profile*.
12. **The game list has a page of its own**, `/games`; the dashboard shows the five latest.
13. **One page draws both kinds of study**, the fixed panels through `fixedSections` and
    `withFixedSection` in `lib/studies.ts`. Replaces the separate page and `STUDY_PANELS` in
    *The fixed studies are a tab, not a migration*.
14. **A plan shows one week open and one day at a time**, a task is a box per count, and its
    other controls are behind one edit button. Weeks still fold. Replaces the stepper and
    *A finished day or week folds on arrival*.
15. **An exercise sheet shows one position at a time**, and daily steps are asked one at a time.
16. **A review is one list**: written moves, marked moves nobody wrote up, and long thinks.
    Replaces the two groups in *A review is two kinds of writing*.
17. **The drill's board and what is said about it sit side by side** from 900px. Replaces
    *The card is one column, and the board is on top of it*.
18. **A list opens beside the board on Openings**: a press selects, a second one opens.
19. **The patterns and studies lists are sections with the filters down the side** (`TagRail.tsx`,
    in the `rail` of `Library`). Each thing is listed once, under the first of its tags
    (`sectionsByTag`), and **dragging the tags in the rail arranges the list**. That order is
    `tagOrder` on the user document, by kind, and not the vocabulary's: it cuts across the
    groups, and a drag must not move a tag to another group. `getStudyTags` and
    `getPatternTags` return it, so pills follow it too; a tag added since goes last.
    Replaces the one column of rows in *The overview is a finder, not a wall of cards*.
    A pattern says how many of its examples are among the drills, `1/2 in drills`, read off the
    position each opens on (`exampleDrillIds`), so nothing is stored for it.
20. **Internalise asks about the pattern itself as well as its changes**, where the changes have
    boards to hide it among, so the answers are *It works* and *It does not work*. It is the
    first example only, since a later one may show where the idea gives out. The questions are
    shuffled, then dealt round the patterns: soonest due first put everything new in one run.
    **The boundary drill is Internalise**, in Practice (`lib/internalise.ts`):
    where the notes below say *pattern drill* or `/patterns/drill`, they mean it. It picks its
    questions first, as Practice does: tags (any of), your record, and due now or all, kept in
    the address. A right answer before a card is due leaves its date alone. `drillOff` leaves a
    pattern out (absent means asked), and its own page still asks it. `?pattern=` skips the
    set-up.
21. **Drills, in Practice, are positions you picked, played out against an engine.** Each is a
    document in `drills` (`lib/drill-position.ts`, `Drills.tsx`), from a move of a game, a
    pattern's example, an exercise or a pasted FEN, and `origin` is the way back to write it up.
    **Its id is made from the position**, so the same one is there once however often it was met,
    and adding it again opens the one you have. Its `drillTags` are a vocabulary of their own, so
    a saved filter on one is a set across every source. **All** of the tags picked are asked for
    here, where the other parts of Practice ask for any (`every` on `TagFilterRows`). `AddToDrills` is the one button and
    `DrillDialog` the one form; the goal it starts on is the engine's reading. Whether the
    mistake was reviewed or the exercise solved does not matter. On a game it takes the last
    position where it was your move, so a mistake on the board adds the one before it.
    It is `PracticeBoard` with a `drill`, and it ends itself: a win when you have a mating piece
    against a bare king, a miss once `practiceVerdict` says the win or the draw has gone, a draw
    after `HOLD_MOVES` of your moves. A position that *starts* with a bare king is mated out. The
    record is read off `practice`: a first try carries `goal`, one played again does not and is
    not counted. **Patterns are not drilled, only internalised.** `drill` and `drillBot` on an
    example are legacy: `getDrills` moves what still carries them, with its tags and tries.

22. **One press analyses a game all the way.** The queue runs both passes on a game before the
    next one (`drain` in `lib/analysis-queue.ts`): the first is saved before the second starts,
    so stopping there loses none of it. A game with only the first gets only the second, which
    is what *Finish analysing* is. There is no button for the second pass alone. Replaces *The
    second pass gets a slice-wide run*.
23. **A drill names its opponent**, `bot`: absent is Stockfish, `maia` is Maia at `MAIA_MAX`,
    fetched only by the first card that needs her (`lazyMaia`).
24. **Practice is where everything is trained.** `/learn` holds six parts under `drill`
    (`lib/training.ts`): my mistakes, Openings, Drills (`play`), Internalise, exercises and stats.
    `/patterns` only sets patterns up, and its two old drill addresses redirect. A pattern's
    tag is `ptag` in the address, since `tag` is the games' own filter. The page changes part
    without a navigation, so each part is handed the address it opens on.
25. **Saved filters are yours.** `savedFilters` on the user document: an id, a name and the query
    string the pages already write (`lib/saved-filters.ts`), so a new filter needs nothing
    there. On Practice for every part, and on Mistakes for the ones about your games, which
    leaves a saved practice record alone. Replaces *There are no saved slices*.
    **Home deals from one of them**, picked on its card and kept as its id in `homeFilter`, so
    changing the filter changes Home. None picked, or one deleted since, is Home's own.
26. **Stats are read off the records**, nothing is stored for them (`lib/practice-stats.ts`): by
    kind, tag, pattern, and the moves filter's own rows, each row a drill of itself. They are
    ranked by a rate that starts from one right and one wrong, so one miss in one does not
    lead. A record holds totals and its last date, so there is no trend over time to draw.

27. **A note is for a move that was not a mistake**, and on your own move it asks for the plan:
    what it was, whether it was right (`outcome`: right, or another plan was better) and why,
    looking back. The answers are fixed so they can be counted. *Write about this
    move* beside the board starts one. **Removing a move writes at once**, behind a question, and
    a review left with nothing in it is deleted rather than stored empty. **Remove this move**
    under the move list takes off a move you added to the board. A saved one asks first, and
    goes from the saved lines and from the review's lines together, or it came back.
28. **A folded move says how much is written on it** (`howWritten`): *Written up* in blue, *2 of 3
    answered*, or *Tags only* in grey. Grey and not amber, since tags alone are a complete review.
    **Every list of games says the same** (`gameWritten`, `GameWrittenTag`) where it said
    *Reviewed*: *Written up* once one move is written in full, since one deep analysis a game is
    the method, then *Part written*, *Note only*, *Tags only* or *No text*, with the moves counted on hover.
29. **A task's boxes are marked one by one**: a press goes done, not done, open. `missed` holds
    which boxes, so one rapid game of two reads as one done and one not; `true` was the whole
    task and is read forward. `taskMissed` is nothing left to say with some not done. Replaces
    *ticking the task clears it* in the note on marking a task as not done.
30. **A plan is two tabs, Recap and Weeks.** A finished plan opens on the recap and a running
    one on today. `planRecap` (`lib/plan-recap.ts`) is read off the days reached, nothing is
    stored, and today counts only what has been said about it. `?week=` opens a week, which is
    how a game opened from one comes back to it. Ratings and scores are on the recap.
31. **A sprint and a week each say what they are about**: `sprintFocus` on the plan, by sprint,
    and `focus` on the week, both written through `PlanFocusNote` and shown with today's tasks on
    Home. Its references are the plan's books with the chapter as the note; one without a link of
    its own opens the book's, matched by title.
32. **The repertoire is positions, not lines** (`lib/repertoire.ts`). A `Book` maps a position
    key to the moves saved there and the key each leads to, so two move orders meet by
    themselves and a comment or a link belongs to the position. One document a colour in
    `repertoires`, the book packed as one JSON string: one read, and nothing in it indexed.
    Every change goes through `editRepertoire`, a transaction on the server's copy, so a phone
    and a laptop cannot undo each other, and so editing needs a connection.
    **Trying a move is not saving it**: what is not saved is amber with one Save under the
    board, and taking it off asks nothing. Removing a saved move asks, says how many go with
    it, and keeps what another order still reaches.
    **What you draw belongs to the position, like its comment**, and one Save takes both. A
    `BookNote` holds what is not saved, on the device until it is, and `unsavedIn` says which
    half differs so only that half is written. `onShapes` on `MoveTreeBoard` is for a screen
    that keeps drawings outside the tree, as this one does.
    **A game is read on every visit and nothing is stored on it** (`readGame`), so editing the
    repertoire re-reads every old game. It left at the **last** position it shared with the
    book, so a transposition back in is not leaving: `you` had a move prepared and played
    another, `them` played one you have no answer to, `end` is your line running out. A game
    that shared only the starting position never entered it and is in no average. Bots are
    left out. A transposed game opens by the order you have saved (`savedLine`), or the board
    would offer its move order as something to save. **Leaving your prep is not a mistake**: the game page says what the engine
    thought of the move on a line of its own, and only where the game is analysed.
    On By opening it is a third view of the same table, beside Count and Percent.
    Every game number on the page follows the dashboard's own filter (`useSlice`), without its
    colour, which is the repertoire's (`colorPicked`). **The figures at the top are for the line
    on the board**, the whole repertoire at the start, and every prepared move and line in the
    list carries its own. Book moves count from move 1 everywhere, so lines compare; the top
    also says how many came after the position.
    **The openings a line goes through are found by position, and the studies by those
    openings** (`openingsMet`), so neither is linked by hand. `openingIds` and `studyIds` left
    on a stored position are inert.
    **`/openings/mistakes` lists every place a game left it and nothing was done about it**
    (`openExits`, `OpeningExits`), under the dashboard's filters; Home shows the first five of
    the last three months. The filters go along to the game or the repertoire and back. Their
    moves with no answer and yours that were not the prepared one, latest first, each once
    however often it happened. Their move opens the repertoire and
    goes once it has an answer; yours opens its latest game on that move (`?ply=`) and goes
    once something is written on it there. The prepared move is not
    named there, so the position can be tried first. A row is drawn like a game to
    review: the last game's result and opponent, the whole opening route and a tag for the
    move, never the moves that got there.

33. **Openings, in Practice, asks the repertoire move by move** (`lib/opening-drill.ts`,
    `OpeningTraining.tsx`, `OpeningDrillCard.tsx`). One question for every position where the move
    is yours, met once however many orders reach it. **The moves that get there are played out
    first**, at a pace you can follow (`STEP`), so it is never a position out of nowhere.
    **A branch is asked whole** (`dealLines`): weight picks a move, and every move of yours on its
    line is asked, from the first down to where the branch ends, each once a round. Asking only
    the move picked showed the ones in between and never asked them. Down the same line the board
    carries on from your last answer. A move found nearly every time is shown on the way instead. Any move saved there is right, and so is one that reaches a saved position by
    another order, which is `readGame`'s own rule for not having left. A right answer with no
    comment, drawing or game behind it moves on by itself; a miss asks before it tells.
    **A game is not an answer.** Where your games left the repertoire by your own move
    (`slipsOf`) is read off the games and kept apart from the record: *to reinforce* until you
    find the move here after the latest of those games, weighted twice a move never shown
    (`openingWeight`), a filter of its own and a table of its own in the stats.
    The opening and the colour in the filter bar pick what is asked; the rest of it only says
    which games are looked at for mistakes. `side` and `line` ask one line from its last
    position on, which is *Practise from here* on the repertoire.
    Answers are in `repertoirePractice`, a document a colour, by position, so a book edited
    keeps them and `editRepertoire` never touches them; its `days` counts answers a chess day
    with an `increment`, so two devices add up. The goal is `openingGoal` on the user document,
    and a second go at a move counts for neither.

**What a new screen has to follow.** The board is the most colourful thing on it. One cream
button a view. One job per hue: blue is selected or yours, violet the engine, green and red
won and lost, amber a mistake or something needing attention. Nothing under 12px but the
board's coordinates. No glyph icons (`ui/Icon`), no all caps, no monospace. A caveat goes
behind `ui/Info`. Colours are the tokens in `globals.css`, never a Tailwind palette name.

## Key Decisions
- **Games are fetched from the browser, not through a route.** They went through two route
  handlers, on the belief that chess.com needs our `User-Agent`. It does not, and both sites
  allow a browser to ask. Through the server everybody was one caller: lichess takes one
  request at a time, chess.com refuses overlapping ones and can block an application, so two
  people syncing at once were each other's problem. From the browser each is on their own
  connection. `ask` in `lib/providers/shared.ts` sends no header of ours, because a custom
  one makes the browser ask permission first and the sites refuse it. Both providers still
  come out as one `SyncedGame` shape.
- **A sync has brakes, and they are on the device.** 200 games a site, at most twelve months
  of chess.com a time, one request after another. The button rests two minutes from the
  *start* of a sync, so a reload is not a way round it, and ten after a 429; a username that
  does not exist is not waited out. `lib/wait.ts` keeps it in localStorage, and the same
  clock rests **Refresh**. It stops accidents, not somebody determined to get past it.
- **A sync knows how far it got, so the cap cannot leave a hole.** Asking for *the last N*
  did: anything past N was lost to every later sync. `syncReach` on the user document holds
  the stretch covered per site, username and class. **New games** reads oldest first from
  its end, so stopping at the cap is a place to carry on from; **Older games** reads back
  from its start. Classes that are level share one request. An account from before it was
  recorded reads its stretch off the games it holds. A sync starts two days behind the last
  one, because chess.com publishes late, and sixty for daily games, which lichess dates by
  when they began.
- **Deterministic game ids** (`chesscom_{uuid}`, `lichess_{id}`), and `saveGames` writes with
  `merge`, **only the games that are new or came back different**. It rewrote every game it
  was handed, and the free plan is 20,000 writes a day between everyone. A field added later
  still lands on a game the next time that game is fetched.
- **Phase entry clock is normalized to the control's base time**, not absolute seconds, so 3+2 and
  15+10 can be compared in one column. It can read above 100% when the increment has outpaced the
  time spent.
- **Game phases are the user's own named segments**, in their own move numbers, and they
  are a setting rather than a constant. `phases` on the account holds only where each one
  *begins*; `gamePhases` in `lib/clocks.ts` turns that into ranges, each ending where the
  next starts and the last running to the end. Contiguity is therefore not something to be
  careful about — the original sketch had 16-30 and 30+ both containing move 30, and that
  is now unrepresentable, because there is no second number to disagree with the first.
  The defaults are opening setup (1-4), variation development (5-10), structure definition
  (11-15), tactical / strategic duel (16-30), pre-endgame (31-50), endgame (51+); the last
  two were one bucket of 581 games until it was split.

  The editor does *not* sort as you type. It did, and setting a phase to start at move 4
  re-sorted its row to second place halfway through typing "45", so the "5" landed in
  whichever field had taken its place — the same shape of bug as a tag picker that closes
  itself when you pick the first tag. It tidies on blur instead, and a phase whose
  successor starts before it does reads `empty` until then.

  The label is also the stored filter value (`?phase=11-15`), so moving a boundary renames
  a phase and a link to the old one stops matching. That is the honest outcome: the slice
  it named no longer exists.
- **A move is graded by the band it fell out of, not by what it cost.** Centipawn loss
  asks "how much did this cost"; the question is "what did it cost *you*", and from a won
  position those have different answers. Simplifying from +9.0 to +3.5 gives away five
  pawns of evaluation and changes nothing about the game. Under the old rule that was a
  blunder, which made the winning band the noisiest row in every table and most of it
  noise — the fault rate there fell from 9.5% to 4.1% when this landed, and `winning` went
  from one of the worst bands to the safest. So: staying in your band is an **inaccuracy**
  whatever it cost, falling out of it is a **mistake**, and falling further is a
  **blunder**. Two falls are graded softer than their distance suggests, and both earn it
  at an end of the scale where the band has no floor or ceiling to measure against.
  `winning → better` is the only one-band fall that does not change what the position is
  for: you were on top and you are still on top. `losing → mated` is its mirror — a
  position already lost has no better move to point at, so marking the move that ends it
  would be blaming you for that one rather than for the twenty before it. It is the one
  fall into mate that is not a blunder.
- **One function grades the move you played and the candidates you did not.** `gradeOf` in
  `lib/bands.ts` returns a severity or null; `classifyMove` turns it into a mark and the
  second pass turns it into whether a candidate held. They were two rules in two units
  saying nearly the same thing, and a move could be flagged while the second pass counted
  it as having held — which is exactly what turned up on a real row. A test walks 30,000
  evaluation pairs and asserts the two can never disagree.
- **The threshold is part of that rule, and leaving it out was the first attempt's bug.**
  A band boundary is a line in the sand: +1.01 to +0.99 crosses from better to level and
  costs two centipawns. Grading that as a mistake is grading jitter, and counting it as a
  candidate that failed to hold is the same jitter wearing the other hat. `mistake` is now
  the only thing centipawns decide — whether a move is worth marking at all — and the
  blunder threshold is gone, because how bad a marked move is comes from the fall.
- **`?!` is recorded and shown only if you ask.** It was never shown at all, on the
  reasoning that it is the mark a context excused. That reasoning is now literal rather
  than approximate: an inaccuracy is a move that stayed in its band. `marks` on the account
  says which severities reach a screen, a count and a review, and defaults to `?` and `??`,
  which is what the app has always shown.
- **The engine runs in the browser, and only there.** There was an `/api/engine` route and a
  per-device switch to send positions to it, for phones. It went, unused: one Stockfish per
  server process read its output through a single shared listener, so two requests at once
  could each be answered with the other's position. `lib/server-engine.ts` stays only for
  the analysis skill's local precompute script, which searches one position at a time.
  `firebase-admin/auth` still cannot be loaded at all — jwks-rsa 4.1.0 declares jose 6 and
  then `require`s it from CommonJS — so tokens are checked against Google's
  `accounts:lookup` with the public web API key, which is what that key is for.
- **The engine runs in the browser**, Stockfish 19 lite single-threaded in a worker, copied to
  `/public` on postinstall and gitignored. Single-threaded is deliberate: the multi-threaded build
  needs cross-origin isolation headers. Lite is equally deliberate: the full build ships a 99 MB
  NNUE network against the lite build's 1.8 MB, which is not something to hand a browser. An
  upgrade renames the files, so the copy script sweeps the previous version out of `/public`
  rather than leaving it to be deployed for ever. Requests are queued rather than rejected when busy, and
  cached by FEN — games in one opening share most of their early positions.
- **Analysis is written per game as it finishes**, both as a `StoredAnalysis` for filtering and as
  an `annotatedPgn` carrying the symbols on your own moves. Stopping a run therefore loses at most
  one game. Only your moves are annotated, and only the two marks `isFault` allows, so the PGN
  you copy out carries exactly what the app shows.
- **The providers do not share a termination vocabulary.** chess.com says `timeout` for running
  out of clock; lichess says `outoftime` and reuses `timeout` for a player who walked away.
  Matching the raw string silently undercounted the flag KPI. `normalizeEnding` in
  `lib/termination.ts` maps both onto one `Ending` union, derived at read time so no re-sync is
  needed, and everything counting endings goes through `isFlagged` / `endingOf`.
- **Clock readings are in move order on both providers**: reading `i` belongs to ply `i`.
  chess.com puts `{[%clk h:mm:ss]}` on every move in the PGN; lichess returns a `clocks` array
  that is *sometimes* one longer than the move list, carrying the clock as the game ended after
  the last move. `alignClocks` therefore drops anything past the move list from the END.
  It trimmed the front for a long time, on the stated belief that lichess prepends the starting
  clock — it does not, and the shift handed every player's think to their opponent on any lichess
  game that carried the extra reading. The check that settled it: against one game's own PGN,
  `clocks[i]` agreed with ply `i` on 107 of 107 plies and the shifted reading on 1. Note that
  games synced while the trim was wrong are stored shifted and cannot be repaired at read time —
  the first reading was dropped at sync — so they need a re-sync. `timeSpentPerPly` diffs each
  ply against two plies back and adds the increment, because a reading already includes it.
- **Engine games are excluded unconditionally**, in `matchesCriteria`, since they say nothing
  about play against people. Lichess marks them with `aiLevel`, which is what `opponentIsBot`
  reads; chess.com's public archive carries no bot marker and its bots are ordinary accounts, so
  they are indistinguishable there. Matching on the opponent's *name* would be wrong — a real
  chess.com human in this data is called `anonymous1177`. Bot games are still stored and flagged
  rather than skipped at sync, so a re-sync backfills the flag on games saved before it existed.
- **The board uses the Cburnett piece set** (via lichess-org/lila, CC BY-SA 3.0), vendored in
  `components/PieceSprites.tsx` as twelve SVG symbols that each square references with `<use>`.
  Unicode glyphs were tried first and are not good enough: the hollow white pieces render
  differently per font and vanish on a light square. The sprite sheet is a raw string rather than
  JSX, since hand-converting every `fill-rule` to `fillRule` would only invite transcription
  slips. Board colours are deliberately off the zinc palette — a board has to read as a board.
- **Every square is pinned to a grid fraction and the pieces are absolutely placed**, because a
  board that resizes as you step through it is unusable. Both failure modes were real: rows that
  sized to their contents grew around a tall piece, and a board column sized with
  `minmax(0,28rem)` took its width from the readout *under* the board, so the board shrank on
  moves with no clock reading to show. The track is a fixed `28rem` for the same reason.
- **The mark is on the square the move landed on, not only in the list.** The move list
  has always carried the `?` and `??`, and reading them there means looking away from the
  board to find out that the move you are staring at is the mistake. On the square it is
  the same fact where you are already looking: a filled circle in the corner of the
  destination, red for a blunder and amber for a mistake, the way a chess site marks one.

  It is drawn in the square's own `viewBox`, like the piece sprites, so it scales exactly
  with the board at every width rather than needing a font size per breakpoint.

  **It straddles the corner, and at the board's edge it moves to the opposite one.**
  Straddling is how a chess site draws one and reads better than a circle tucked inside the
  square — but the board clips its own overflow for its rounded corners, so a badge on the
  top row or the right-hand column came out with a slice missing.

  Two wrong fixes came first, and the second is the instructive one. Flush everywhere
  traded the look on fifty-odd squares to rescue fourteen. Flush on the edge squares alone
  kept it where it mattered, and still left those fourteen looking *different* — a circle
  jammed against the piece rather than hanging off the corner, which reads as a rendering
  fault on exactly the squares where you most want to trust what you are seeing.

  Moving it is the answer: the same marker, same size, just in whichever corner has board
  left to hang over. `rows` is already in the order it is drawn, so the first eight entries
  are the top row and every eighth is the right-hand column whichever way the board is
  turned — which is all the badge needs to know. Each axis flips on its own, so a square at
  the top keeps its horizontal overhang and one at the right keeps its vertical.

  **Hanging over a neighbour also means winning against it, which takes a `z-index`.** Every
  square is `relative` with none, so all sixty-four sit in one painting layer and the part
  of the badge outside its own square lost to the square it hung over — the circle rendered
  with a flat slice off the top, and `overflow: visible` had nothing to do with it. The
  layout was always right: the overhang measured 7px outside the square while it was still
  invisible. Hiding the neighbour brought the missing arc straight back, which is what
  named the cause. `z-10` on the one square carrying a badge clears it over all of them in
  every direction, and nothing else on the board sets a z-index for it to fight with.

  The colours sit beside `MARK_COLOR` in `lib/review.ts` rather than in the board, for
  the reason that map exists at all: the marks are a severity scale and a scale only
  works if it means the same thing everywhere. `markBadge` is a step stronger than the
  written ink because it sits on a light board square rather than a dark panel, and it
  carries its own ink colour, since white on amber cannot be read.

  **It covers the whole scale, not just the two marks usually shown.** `marks` on the
  account decides what counts as a fault and defaults to `?` and `??`; turn inaccuracies
  on and `?!` starts reaching the move list, and would reach the board. A mark with no
  badge would draw nothing at all, which reads as the board having failed rather than as
  a setting being on.

  It shows only on the game as played. `cursor` is -1 off the game's own line, so a move
  you played out in a variation carries nothing — which is right, because it was never
  analysed. Checked on the real thing: standing on the variation that *replaces* a
  blunder, at the same ply, draws no badge.

- **What went wrong is its own dashboard.** The games dashboard answers "how did these
  go" — results, openings, clock, rating — and had three panels answering a different
  question bolted underneath it: the engine's readings, the second pass's verdicts and the
  Mistake database. Those moved to `/mistakes`, which asks only that question and can
  therefore ask it properly: every marked move as a row, with the game it happened in, and
  two filters the games dashboard has no use for.

  It **shares the filter panel rather than copying it**. `FilterPanel` was two hundred and
  sixty lines inside the dashboard, which was fine while there was one; a second copy would
  be a second place for "1 week" to stop meaning seven days. Both pages read and write the
  same query string, so the link between them carries the slice — arriving with the filters
  cleared would mean setting them twice. The panel takes an `extra` slot for the rows one
  page adds, because "narrow what I am looking at" should be one box wherever you are.

- **The square a mistake landed on and the piece that moved are read off the notation.**
  A SAN already carries both — `Nxd4` is a knight to d4 — and castling is the only case
  needing the colour to say which square the king reached. Replaying every analysed game
  to learn the same two things took **1.9 seconds against 2 milliseconds** for the parse,
  which is the difference between a page that re-filters as you press a chip and one that
  does not. It is checked against a real `chess.js` replay on all 1485 marked moves in the
  data: the square agreed on every one, and so did the piece.

  Nothing new is stored. This is the same habit as `materialByPly` — the answer was
  already in `game.moves` and `analysis.moves`, and the only question was how cheaply it
  could be got out.

- **The heatmap draws the squares the moves were played on, and e5 is e5.** It had a
  `from my side` view that mirrored a Black game's ranks onto White's, so that a weakness
  in front of your own king read on one rank instead of two: rank 2 as White and rank 7 as
  Black are the same square relative to you.

  The argument was about *relative* geometry and the board it was drawn on carried
  *absolute* labels, and that contradiction made it lie. The square printed `e5` held
  White's e5 mistakes **and** Black's e4 ones, and e4 and e5 are not the same square to
  anybody — 1.e4 e5 puts two different pawns on them. The top of the ranking read `e5 —
  77` about two squares at once, where the honest reading is e5 with 70 and e4 with 51.

  A relative board can be built; it just cannot be labelled with square names. It would
  need its own coordinates — "my second rank" — which is a second system to learn for a
  question the **Colour** chips already answer: narrow to one colour and rank 7 is rank 7.
  So the mirror is gone rather than relabelled.

  It is a board-shaped chart rather than the `Board` component: there are no pieces to
  place and no moves to make, and teaching the real board about arbitrary square tinting
  would complicate the thing five screens depend on for the sake of one that is not really
  a board. Shaded against the **worst square** rather than the total, the think-time bars'
  rule — sixty-four squares split as shares would all be slivers.

  **Nothing in it is explained in a sentence.** It carried two paragraphs — what the
  mirror did, and what the shading was measured against — on a panel whose whole content
  is a picture. The counts are drawn on the squares, the ranking is beside them with the
  worst square's bar running full, and the share of all mistakes is a column rather than a
  clause. That is the rule the rest of the app already follows: if a control needs a
  paragraph, the paragraph is a signal about the control.

- **Every square is the filter for itself, and the board therefore does not apply it.**
  The habit a variation row and a phase count already follow — the figure you are reading
  is the slice you want next — and here it is the whole reason the chart is a board rather
  than a list: "all my mistakes on h4" is a question you ask by pointing.

  The subtlety is that a picker cannot apply its own choice. `exceptSquares` strips the
  square filter and nothing else, so the board draws every square it would have drawn
  while the list below shows only the chosen ones. Without it, pressing e5 would leave a
  board with e5 on it and no way to choose a second square or to see where else things
  land. Every *other* filter still narrows it, which is what makes it worth pointing at:
  the board becomes 226 queen moves over 55 squares, and picking from that is a different
  and better question than picking from all sixty-four.

  Squares are a list rather than one, because "h4 or e5" is a real question and the board
  is a surface you can press twice. The filter panel grows a **Square** row only once
  something is picked — sixty-four chips would be a board drawn badly, and the board is
  already upstairs doing that job — so the row is the record of what was chosen, in the one
  place everything else active is listed. Those chips count against what the *board* was
  showing rather than against the whole slice, because that is the number the press
  produced: with the queen filter on, h4 reads 9 and not 43.

- **Where you stood is a filter, and it is the one the analysis kept asking for.** The
  verdict is *named* after the band you fell from — `threw it` and `missed the follow-up`
  are the same fall from two different places — and it was the one axis of that naming the
  page could not narrow by. "Every mistake I made while winning" meant leaving the app and
  writing a script.

  It costs nothing to know. `cpBefore` is stored on **every** move the first pass
  evaluated, not only the marked ones, so `standingOf` gives both the numerator and a real
  denominator: a chip can say *326 of 5,984 moves played from winning are marked* rather
  than only how many of your mistakes happened there. That is the same bargain the piece
  and phase rows make, and unlike the verdict column beside it the coverage is 100% — no
  second pass required.

  **A band's share is partly its own geometry, and the row says so.** The mark is defined
  as falling *out* of the band you were in, so a narrow band marks more than a wide one
  whoever is playing, and `winning` and `losing` have no ceiling or floor to fall through
  at all — which is why `losing` reads a true and useless 0 of 3,702 and keeps its chip
  anyway. That is the one thing the control cannot say for itself, so it is a tooltip on
  the heading, the rule the chess-day boundary already follows.

  `mate` is left out: a position past the mate score is one you are being mated in, and
  the grading refuses to mark a move there.

- **The row is the move, what it cost and how long you took — then the trivia.** It read
  move, square, *opponent*, evaluation: the opponent's name had the whole middle of the
  row and the two figures you actually scan for were a small grey afterthought at either
  end. Now the left is the question — the piece, the move, the square, the evaluation and
  the clock, the last two a size up — and who you were playing and when are small, muted
  and pushed right, where they do the one job they have, which is finding the game again.

  It is a flex row with fixed widths on that left cluster rather than a grid. The columns
  still line up, because each of those is a fixed width; what wants to disappear at a
  narrower window can then simply be hidden, instead of a second grid template that has to
  be kept in step with the first.

  **The pieces are the board's.** They were Unicode figurines — the trap the board itself
  hit and wrote down, where one font renders them as outlines and another as solid blocks
  — and at the size a row wants them they were a smudge. These are the same Cburnett
  symbols every board on the site draws, referenced by `<use>` off one sprite sheet
  rendered once in the panel, so they scale with no font size per breakpoint. They are
  drawn in **your** colour, which the text version could not say: a solid black pawn on a
  row about a game you played as White was quietly wrong about the position.

  The reading beside it dropped the `from →` half of its axes line, because where you
  stood is its own column now and printing `winning → level` there would be the same word
  twice on one row.

- **What the position asked for is a filter, in the app's own word for it.** The breadth
  separates a line you had to find from a position that forgave anything, and it decides
  which column of the transition table a verdict is named from — so it is the other half of
  **Where you stood**, and the pair is what makes "I was winning and *anything* would have
  done" a slice rather than an anecdote. It is 132 moves.

  `sharp` / `tight` / `stable`, from `breadthOf`, and not the raw count of holds. Counts
  were tried and are worse: they look precise and are not, because what counts as few is a
  setting (`narrow`), and `5 of 5` and `3 of 3` are the same thing said twice. The names
  are what every other screen already calls it.

  It is the one row with **no denominator**, and that is not an oversight: a move nobody
  marked has no candidate count, so there is nothing to be a share *of*. The coverage sits
  beside the chips instead — `1177 of 1641 read` — and a move the second pass has not
  reached is dropped by the filter rather than guessed at, the rule a think filter follows
  for a game with no clocks.

- **The filter is one table, not a pile of buttons.** Ten tidy label-and-control rows in a
  grid, then seven more underneath in their own `flex` stack with their own labels lining
  up with nothing: that is how a panel ends up reading as a heap. `FilterRow` and
  `FilterGroup` are exported from `FilterPanel` so a page's own rows are rows of the *same*
  grid, and the `extra` slot renders inside it rather than after it. Every row is a name on
  the left and a control on the right, every chip is the one `Chip`, and the label column is
  right-aligned so the names end where the controls begin. `FilterGrid` is exported beside
  them for the page that filters something which is not a slice of games at all: the
  patterns finder has no use for a single row below, and still must not be a second answer
  to how wide a label column is.

  Two groups rather than seventeen rows: **which games** are in the slice, then **which
  moves** of those games you are reading. The split is real rather than decorative, and the
  heading is hidden when a page has only the first — a heading over the only group is a line
  that separates nothing.

  **One Reset.** The panel knew about its own filters and nothing about a page's extra ones,
  so the mistakes page had grown a second `Clear` beside it: two controls that both mean
  "stop narrowing". The page hands over how many of its own rows are active and what to do
  about them, and there is one button, which appears only once something is narrowed.

- **The filter's look lives in one file, and the redesign is what made that true.**
  `FilterPanel.tsx` exports every piece a filtering screen draws — `FilterFrame` (the
  box: an icon, the title, a line saying what the slice is, Reset, the fold, a strip of
  removable pills, the rows and a footer), `FilterRow` (the
  name **above** its control now, rather than in a label column), `FilterGrid` and
  `Segmented` — and `Chip` is the other half. The games dashboard, the mistakes page,
  the drill and the patterns and studies finders all draw from those, so changing how a
  filter looks is a change to two files.

  **One choice is a segmented track, many choices are chips.** Site, colour, the window,
  review and arrival can only ever hold one value, so they are a dark track with the
  pick raised in it; anything that can hold several is a `Chip`, outlined and green when
  on. The difference between the two kinds of row is visible before anything is pressed.
  The track wraps rather than scrolling at phone width.

  **A segmented row gets the panel's width, never half of it.** Site sat beside I played,
  and Review beside My rating, and a track squeezed into half a panel wraps its last
  choice onto a line of its own. So rows stack, one under the other. On a phone the short
  yes / no / any rows are `inline`, the name beside the track, which is what three rows
  of two lines each were costing.

- **On a phone the filters are somewhere you go, not something you scroll past.** Learn
  was 4,200px of filter rows with the board under all of it. Three rules fixed that and
  they are the whole phone layout of a filter:

  **The two panels are tabs below `lg`** — Games and Moves, each carrying how many of its
  filters are on, so what narrows the other tab is never out of sight. From `lg` they are
  side by side as before.

  **A filter panel starts folded on a phone** (`usePhone` in `Section.tsx`), because on
  the dashboard and the mistakes page you came for what is under it. Learn passes
  `startOpen`, since there the filters are the first thing you do.

  **Learn shows the filters or the drill, never both, below `lg`.** Apply is a bar pinned
  to the foot of the screen and swaps one for the other; *Change filters* swaps back.
  The card under the filters is kept, so *Cancel* returns to the position as you left it.

- **The drill fits one phone screen.** The board is the width of the screen, and once you
  have answered the verdict and its buttons are pinned at the foot, so what the move was
  worth, their reply and *Show answer* are seen together. The bar lets go while the
  write-up is open, where the keyboard has taken half the screen. Focus moves to it with
  `preventScroll`, because `autoFocus` scrolled the board off the top. The board's cap has
  a floor of 18rem: what a landscape phone has left after the prompt came to 23px.

- **What a phone needs everywhere.** The shell is `dvh`, since `vh` counts the browser's
  own bar. Fields are 16px below `sm`, because iOS zooms the page into anything smaller.
  A control that shows on hover is always shown on a touch screen (`pointer-coarse:`) —
  the plan's *not done*, note and remove buttons were invisible there. The board's step
  buttons are drawn (`StepIcon`), since a phone renders ⏮ and ▶ as colour emoji. A row
  that runs out of width wraps onto a second line rather than squeezing: the game row, the
  mistake row and the plan task all do. And a game's board comes before the engine's
  readings, which were two screens of it.

- **A page's own rows are a panel of their own, beside the games.** The drill's
  positions and the mistakes page's moves were a second group inside one tall box; now
  `extraTitle` puts them in a second `FilterFrame` next to the games one on a wide
  screen, and the page's `footer` — the drill's Apply — sits under the rows it applies.
  Both panels carry removable pills for what is on; the moves panel's come from
  `moveFilterPills` beside `MoveFilterRows`, so the drill and the mistakes page say it
  alike.

  **A class you turn on shows its clocks under it.** *All rapid* is the whole class and a
  clock on its own narrows to that clock — pressing 15+10 while all of rapid is on leaves
  15+10, rather than taking it away, which is what toggling used to do.

- **The mistakes page and the drill share one moves filter.** They narrowed the same
  thing — moves out of your games — with two sets of rows, so the piece and the clock
  could be asked on one page and how the game went only on the other. `MoveFilterRows`
  is the one set: reviewed, starred and hard to find as yes / no / any, then the mark,
  where you stood, the phase, the piece, the think, the breadth and the arc. Each page
  hands it the moves it is narrowing as `MoveFacts`, which `gameFacts` in
  `lib/mistakes.ts` reads once per game; a marked row and a drill card carry the same
  facts, so `matchesMistake` answers for both.

  **Both pages keep the moves rows in the address**, beside the games filters, through
  `writeMoveFilter` / `readMoveFilter`, so a reload restores the whole panel. The mistakes
  page used to keep them only in state. A phase is read **by its shape** (`11-15`, `51+`)
  rather than against the phases in force, because the address is read at mount, before
  the account's settings have loaded — checking then dropped every custom phase.

  **The tags are behind More filters, under your own groups.** One row per tag group
  lists the tags the moves' write-ups carry, in the vocabulary's order, then the ones it no
  longer offers, then **no tag** (`NO_TAG`). They were one run ordered by use, which is an
  order nobody can look a word up in; `groupTags` is the review form's order, so a tag is
  found where it was picked. A move passes when it carries any tag picked, in any group, or
  none when *no tag* is. It is folded under the same `MoreFilters`
  disclosure the games panel uses — exported from `FilterPanel` so the two cannot drift —
  because most moves carry none and twenty chips would push the everyday rows down.
  A move's tags are its entry's — a repeat ply reads its parent's — plus the tags on a
  note written on that move. The chips are one per tag **name**, standing for every id
  with that name: an old review's word and the same word added to the list later are two
  ids reading alike, and two chips saying one thing is a lie. The Mistakes page lists
  marked moves only, so a tag written on a move the engine did not mark is not there.

  **The drill's five sources were two questions folded into one row.** *Reviewed*,
  *starred* and *every flagged move* were yes-or-no facts about a move, and *starred
  sheets* a fact about a sheet, so they are filter rows now, and the source is only
  **where from**: `Drill from` your games or your exercises, above the panels. Games
  gets the games and moves panels; exercises replaces both with its own — the sheet's
  star and the exercise's tick, solved by default since an unsolved one would be
  spoiled. The games deal is every move written up, starred or marked, hard-to-find
  ones included: that is a row now rather than a silent exclusion.

- **How you have done on a position is its own panel on the drill, not a moves row.**
  *Not seen yet*, *Seen before*, *Wrong last time*, *Often wrong* (at least half your
  tries) and *Right last time* are facts about you and the drill, and `MoveFilterRows` is
  shared with the mistakes page, where they mean nothing. So **Your record** is a
  `FilterFrame` of its own above the other two, and it stays for exercises, which keep the
  same record. The chips are **any of**, so *new, or wrong last time* is one deal.

  **The deal keeps the record it was dealt against** (`applied.stats`), or answering a
  card would drop it from *Not seen yet* and shift the queue under you. Going round again
  deals against the record as it stands now, so *Wrong last time* is only what is still
  wrong. `stats` outlives a round where `results` is that round's score: a second round
  used to count its attempts from the record as it was loaded, losing the first round's.

- **The deal can be flicked through.** The arrows beside *Position 2 of 5* walk it without
  answering, and write nothing, so you can look for the position worth playing against
  Maia. Coming back to one already answered this round is practice (`counted`), like *Try
  again*. The card's engine search is called off when you leave it, or ten flicks would
  queue ten searches ahead of the one you stop on.

- **The fractions came off the chips, and were fixed on the way.** Every chip read
  `164/2946`, which is seven rows of digits to look past — and worse, it was measured
  against the whole slice, so with two filters on a chip went on claiming 506 after the
  list had narrowed to 122. Numbers describing a slice nobody is looking at are not a
  denominator, they are furniture.

  `except(filter, row)` generalises what `exceptSquares` did for one row, so a count is
  taken with the **other** rows in force and not its own — the patterns finder's rule, which
  this page had been breaking. The counts are still computed, because they decide which
  chips have nothing behind them and what the tooltip says, and a check asserts the promise
  is kept: with the queen filter on, the `??` chip counts 103 and pressing it delivers 103.
  They are simply not drawn. `moveTotals`, which counted the denominators, went with them
  — nothing read it any more.

- **A chip is already a pill, so the thing inside it must not be.** The **Where you stood**
  chips put `STANDING_BADGE` inside one: two borders around a word of 10px uppercase, and on
  an *active* chip — which is light — a translucent `bg-red-500/15` with `text-red-300` on
  top of it is very nearly invisible. `STANDING_INK` is the same scale as plain ink for
  exactly this, so the hue still matches the badge on the rows it filters to and there is one
  border instead of two. The badge itself is unchanged where it belongs, which is on a dark
  row.

- **The row says what the second pass made of the move, in the game view's own words.**
  The list was a move, a square, an opponent and a pair of evaluations — and `verdicts`
  already held, for 79% of those moves, the thing actually worth scanning for: the name of
  the fall, how many of the engine's candidates held, and what was on the board. Reading
  it meant opening the game.

  It is drawn from the same three inputs and with the same vocabulary as `EnginePanel`:
  `VERDICT_LABEL` for the descriptor, `STANDING_BADGE[standingOf(cpBefore)]` for its
  colour, and `holds/looked` beside it. A descriptor that read one way in a list and
  another on the game it came from would be two vocabularies for one judgement.

  `verdictsOf` is called once per game inside `mistakeRows` rather than per row — it maps
  over the handful of verdicts a game has and replays nothing, so this costs nothing like
  the material inventory would. A reading you have **dismissed** counts as no reading, so
  a rejected verdict cannot come back through a different screen.

  The coverage is in the panel's heading (`1641 · 1177 read`) for the reason the verdict
  panel states its own: a column that is blank on a fifth of the rows must say it is
  unread rather than letting that read as the second pass having found nothing.

  Below `sm` the row drops back to the four columns it had, because a descriptor truncated
  to two characters is noise where the move, the square and the evaluation are still the
  point — and a hidden grid item still costs its gap, so the track goes with it.

- **A mistake's write-up is edited from its row.** Opening the game to fix a sentence is a
  page change for a line of text, so every row of the mistakes list ends in a ✎ — blue
  where the move is already written up — opening `MistakeEditDialog`: the position before
  the move and the drill's own write-up form (`DrillReview`, opened on the form with
  `startOpen`). One form, so an entry written here, in a drill or on the game are the same
  entry; it saves that one entry with `saveReviewEntry`, as the drill does. The dialog
  reads the game as it stands now rather than as the row was when it opened, so a save
  shows at once and a second save builds on the first.

- **The list is most-recent-first, and that holds inside a game as well as between them.**
  It sorted games newest first and the moves within a game ascending, which is two sorts
  facing opposite ways: move 31 was played after move 12, so under one rule it comes
  first. The alternative — reading a game's mistakes forwards — is a different ordering
  principle, and a list that switches principle at a boundary you cannot see is a list you
  have to stop and work out.

- **When a mistake happened is asked in your own phases, not in buckets of ten.** The
  app already has a vocabulary for how far into a game something is — `GAME_PHASES`, the
  user's own named segments in the user's own move numbers, which the eval graph's
  dividers, the phase table and `decidedIn` all read. Inventing 1-10 / 11-20 / 21-30 here
  would have been a second set of move-number buckets disagreeing with the first, and
  "where do I go wrong in the opening" would have been asked about somebody else's idea
  of the opening. So the chips are the phases, labelled by their ranges with the name on
  hover, and moving a boundary in the settings re-files every row with nothing stored and
  no engine run — the same bargain every derived figure here makes.

  **Nothing had to be measured for it.** `moveNumber` on an analysed move is already a
  count of *your* own moves — ply 4 and ply 5 are both move 3 — which is exactly the
  quantity the phase ranges are in, so `phaseOfMove` is a lookup rather than a
  conversion. `gamePhases` is read once per `mistakeRows` call rather than per row,
  because it is the same six ranges for every one of sixteen hundred.

  It is the dashboard's `Ended in` vocabulary asked a different question, so the row is
  called **Played in**: that one asks how long the game lasted, this one asks when the
  move was played, and a move marked on move 23 of a game that ran to 60 belongs to the
  duel either way. They do not share a filter value — the phase chips are this page's own
  state, not the query string — so the two compose rather than colliding.

- **How long you thought is asked in the bands the think panel already uses.** The same
  argument as the phases one level up: `THINK_BANDS` in `lib/accuracy.ts` is the
  vocabulary the dashboard's think-time panel is drawn in — under 5s, 5-15s, 15-30s,
  30-60s, then 1-3m, 3-5m and over 5m, split three ways at the long end because in a slow
  control a single "over 60s" bucket holds more of the game than everything else put
  together. A second set of boundaries here would be a second answer to "was that a fast
  move". So the constant is exported and `thinkBandOf` is the lookup, and the two screens
  cannot drift.

  The bands are **absolute seconds and not a share of the clock**, which is the opposite
  of the choice `phaseEntry` makes. A phase entry has to be comparable across 3+2 and
  15+10 because it is read in one column; this is a filter sitting directly under the
  Control chips, so narrowing to one clock is a press away, and "under 5s" means the same
  thing to a player in both formats where "4% of the base" means nothing to anyone.

  **`thinkPerPly` is one function because getting a think time off a game is four steps
  with a trap in each** — clocks that may be absent, a daily control where per-move timing
  means nothing, a readings array that may be longer than the move list, and an increment
  already included in the reading. It was inline in `mistakesByThinkTime` and is now in
  `lib/clocks.ts`, read by both.

  **The depth guard belongs to the rate, not to the clock.** `mistakesByThinkTime` counts
  faults per move, so it drops games the current build has not analysed: a shallower
  engine finds fewer faults and would quietly lower one band's numerator. A think time is
  a clock measurement, and a shallow analysis does not make it wrong — so the rows here
  keep every marked move, and the comment in `mistakesByThinkTime` says which of the two
  it is.

  **A move nobody timed is dropped by the filter rather than counted as fast.** The
  question is how long you took and a game synced before clocks were captured has no
  answer; folding those in with the instant moves would be inventing one. How many that is
  is printed beside the chips, and the row says nothing when every marked move is timed —
  which is the case on this account.

  Every row also carries its own think, as a duration (`1m 28s`) rather than a clock,
  since the two are different quantities and the app writes them differently everywhere
  else.

  The think panel's standing caveat still governs how any of it is read: a hard position
  takes longer *and* goes wrong more often, so a slow band reading worse is not the clock's
  doing. What the rows below answer is the *size* of that, which is a different question
  from what causes it.

- **The mark filter offers what the account shows, and the piece filter is figurines.**
  `activeMarks` reads `marks` off the settings, so turning inaccuracies on puts `?!` in the
  row rather than leaving a filter that cannot match anything. Every chip carries the count
  it would give you, measured before this page's own filters are applied — otherwise every
  chip but the active one reads zero, which is the patterns finder's rule. They compose,
  so "where do I blunder my queen" is two presses: 1641 marked moves became 694 blunders
  became 94 queen blunders, and the heatmap followed each time. All four compose, which
  is what makes the rows worth having: 1641 marked moves, 58 of them played past move 50,
  18 of those a king move — and the heatmap of those eighteen is a different board.

- **What was on the board is a row of its own, and each piece is asked three ways.** The
  piece row says what you *moved*, so "my rook endgames" had no answer on it. **On the
  board** does: a press asks for positions with the piece, the next for positions without
  it, the next for either, and all of them have to hold, so a rook and no queen, bishop or
  knight is one slice. It is either side's pieces, since an endgame is named after what is
  left and not whose it is. `board` is one list, `r` and `-q`, so it travels in the address
  like the others. `piecesBefore` reads it off the fast replay, kept per game. The old row
  is **Piece moved**.

- **An ending is a filter of its own, named stronger side first.** Rook and pawn against
  rook needs how many and whose, which the row above does not ask. `lib/endgame.ts` names
  a position from what each side has left: `rp-r` whichever of the two was yours, because
  it is one ending to study, and **I was stronger / weaker** narrows it to a side. That
  control is there only while an ending is picked, and an ending where both sides have the
  same has no stronger side, so asking for one drops it.

  **Two sizes of it.** Pawn for pawn is the named ending and a handful of mistakes; the
  pieces with the pawn difference (`r-r:1`) is the family it belongs to and a hundred. The
  same box writes either, so `RP v R` under *Pawn difference* adds every rook ending a
  pawn up.

  The twelve offered are the ones your own moves reach most, up to five men besides the
  kings, counted before the other rows so that they stay where they are while you narrow.
  These carry their count on the chip, against the rule for the others, because which
  ending costs you most is what the row is for. A position is read as it stands before
  your move, so one in the middle of an exchange is read a piece short.

- **A chip also carries what its count is out of, and without that every one of them
  misleads.** `506` marked moves played in under five seconds against `5` played after a
  think over five minutes reads as a damning fact about moving fast. It is very nearly a
  fact about how rarely anyone thinks for five minutes: those are 11,197 moves and 35
  moves. With the denominator it inverts — **4.5% against 14.3%** — and the ranking of
  every other row inverts with it. Pawns looked like the worst piece on the board at 391
  marked moves and are the second safest at 6.3%, because you move pawns more than
  anything; the bishop is the riskiest at 8.9%. The opening is not 10 mistakes' worth of
  safe, it is 0.4%.

  **It cost nothing to find, which is the point.** The first pass evaluates *every* one of
  your moves, not only the ones it ends up marking, so `analysis.moves` already holds the
  93% where nothing went wrong — the denominator was on disk the whole time. It was
  one pass over the same games the rows come from, bucketing by the same three keys.
  Same habit as `materialByPly` and the SAN parse: the answer was already there.

  **It is counted over the same games as the rows, deliberately, and not by
  `mistakesByThinkTime`.** That one guards on `isComparable`, because it is a *rate* and a
  shallower engine would quietly lower a numerator. Here the numerator has to stay what
  pressing the chip gives you — the rule every chip on this page follows — so the
  denominator has to be drawn from the same set or the two numbers are from two different
  slices and `5/3` becomes expressible. The depth problem is therefore *reported* instead:
  the Mark row names how many analysed games in the slice came from an older build, in
  amber, because those pull every share down in a direction nothing else on screen would
  show. There are none today and there were 138 for months.

  The Mark row keeps its denominator in the heading rather than on each chip — `?`, `??`
  and `?!` all share the one total, so per-chip it would be the same large number printed
  three times. Everywhere else it varies per chip, which is exactly what makes the row
  comparable. The full fraction with its percentage is the chip's `title`: *5 of 35 moves
  you spent over 5m on are marked — 14.3%*.

  A bucket with moves in it and nothing marked is the most useful chip on a row — a thing
  you do often and never get wrong — so an unpressable chip stays legible at 50% rather
  than fading to the 30% that made it unreadable.

- **Each row in the game list says what has been done to that game** — `◆ reviewed` in blue, the
  engine depth as a violet `⚙ d21`, and what the engine found when it found anything —
  `2??` in red and `1?` in amber.
- **An uploaded game is called OTB.** Almost every game pasted in was played over the
  board, so `SOURCE_LABEL.upload` says so, and the clock badge on a game row reads
  `Classical · OTB` with a small board beside the class icon: in a list of online games
  those are the ones you look for. The stored value is still `upload`.
- **A game row says what clock it was played at before anything else about it.** It sat
  in the grey footer as `rapid · 900+10`, the same weight as the date, so scanning a list
  for the blitz games meant reading every footer. `TimeClassBadge` is a column of its own
  beside the result: an icon per class (bullet, bolt, stopwatch, hourglass, sun), the word,
  and the control as players say it (`15+10`). The icons are drawn SVG for the board's
  reason about glyphs, and **one ink**: the shape tells the classes apart, and every hue
  in this app already means something else.
- **Status is a tag, findings are a figure.** Both views use the same two markers — `◆ reviewed`
  in blue, `⚙ d21` in violet — and in both views they are bordered pills, rendered by the one
  `StatusTag` component so the two cannot drift. In the game view they sit in the title beside
  the result, because "the engine has been over this at depth 21" is a state the game is in, not
  a measurement. What the engine actually *found* is a separate figure below, `2?? 1?`, with no
  depth in it. Keeping the depth in both places made the header read as though the number of
  blunders were somehow 21-ish. The depth badge shows on every
  analysed game, including a clean one: without it a game the engine found nothing in looks
  exactly like a game the engine has never seen, which is the one thing the badge is for. The
  Engine filter has a matching `Not analysed yet` to list what is still missing.
- **The engine's colour is violet, and that is the whole reason for it.** It was yellow, which
  sits in the same family as the amber a mistake is written in, so `⚙ d21` and `3?` beside each
  other in a game row read as one thing in two shades. Violet is clear of the amber, of the red a
  blunder uses and of the blue of a review. `no engine` stays plain muted text rather than a
  pill — it is the absence of a status, not one.
- **A move is written up from the move list, by double-clicking it.** Both groups of the
  review are started from a dropdown of every move in the game, and finding move 23 in
  a list of eighty is the slowest part of starting one. A double-click on a move asks in
  a dialog: *Write it up* on your own move, *Note it* on either side's, or *Open* the one
  already there. The card it starts is scrolled into view with its first box focused.
  The dialog is a native `<dialog>`, so Escape, the backdrop and focus are the
  browser's; `asked` lives on the game page because the list and the form are siblings
  there. A single click still only puts the move on the board.

- **A review is two kinds of writing, and the form says which is which.** It was one
  column under a single heading, **Root cause analysis**, which named only half of what
  was in it: the capped post-mortem of the moves that decided the game, and an uncapped
  pile of notes about moves that merely wanted remembering. The note cards even rendered
  *above* the entries, so the first thing under a heading about root causes was something
  that is not one.

  They are different kinds of writing and the difference is the whole point of having
  both. One answers four fixed questions, is capped at three and is about what went
  wrong; the other asks nothing, has no limit and covers either side's moves. So the
  panel is **Your review**, and inside it two groups, each with its own heading, its own
  picker, its own cards and its own empty state. The whole-game note sits in the second
  one, where it belongs.

  A rule and a count rather than a bordered box, because a box inside a box reads as a
  mistake — the `Panel` rule. The count is in the heading since it is what you look up to
  check: `1 of 3` taken apart, `2 moves` noted. Each group carries one line saying what
  it is for, in the words that tell it from the other — that line is the only new prose,
  and it earns its place by being the thing that was missing.

- **A review is four questions about as many moves as the game had.** The method is
  borrowed from incident root-cause analysis: what you were doing, what failed, what would
  have caught it, and what to do instead. Each entry asks, in order: **why you played
  it**, why it is a mistake, what you could have seen or worked out, and what you would
  play instead.

  **There was a cap of three, and it is gone.** The reasoning was that a post-mortem
  blaming every move explains nothing, so forcing a choice makes the review better. That
  is a good rule about a *bad* game and the wrong rule for this app: a long game you
  played well has more than three moves worth explaining, and the cap never stopped a
  weak review — it stopped the fourth entry of a strong one. What it was really guarding
  against is a review of fifteen entries, and nobody writes one of those by accident.

  Everything that made the cap bearable stays, and those were the parts doing the work:
  `repeats` folds one idea missed four times into one entry, and the moves offered
  are still the ones the engine marked. The heading counts rather than rations — `6 moves`, not `3 of 3` — and the
  Notes group's line lost the words *no cap*, which only meant anything while the group
  above it had one. Proposed moves are validated against the position with chess.js and only the legal
  ones are stored, since the point is a move you could actually have played. Each proposed move
  is a row of its own with its own reasoning: a bare move is a line to memorise, while the reason
  is the part that transfers to the next game.
- **One mistake can cover several moves.** The same idea missed for four turns running is
  one thing that went wrong, not four, and writing it up four times would say the same
  sentence four times and count the tag four times — letting one bad evening outweigh a
  month. An entry carries `repeats`: other marked moves it also speaks for. They hold the
  move and nothing else, because the parent's cause, tags and alternatives are already
  theirs. It counted *entries* while there was a
  cap, which is why one explanation covering four moves never cost four of three; now
  that the cap is gone what it buys is the tag count, where the parent is counted once
  however many moves it speaks for — so one bad evening cannot outweigh a month. A ply
  claimed as a repeat leaves the list of
  moves to take apart, so nothing can be both a parent and a child. `tagsOf` counts the
  parent once, which is the whole point; `reviewedPlies` returns both, so the move list
  marks every move the review speaks about rather than only the ones with an entry under
  them. Absent on everything written before this, and read through `repeatsOf` rather than
  migrated — same habit as `betterMovesOf`. It is written to Firestore only when there are
  any, since an `undefined` field rejects the whole document.
- **The first question is what you were trying to do, and it came last.** Without it a review
  records that a move was bad and never records the thinking that produced it, which is the part
  that repeats — the same faulty idea reaches for a different move next game. Old entries open
  with the field blank.
- **No field of a review is required.** An entry used to need a cause and at least one tag,
  on the reasoning that a half-written post-mortem adds a row that says nothing. In use the
  refusal cost the half that *was* written: a line worth keeping could not be saved without
  an essay and a tag beside it. So an entry saves as it is — a line alone, a tag alone, one
  sentence — on the game view, in the drill and in the mistakes dialog. What an empty one
  must not do is count: `isBlank` is an entry with nothing written on it, and
  `writtenMistakes` leaves it out, so saving one does not make the game read as reviewed.
- **The labels are first person and the hints are not.** The questions are the ones you ask
  yourself, so they read "Why did I play it?"; the hint under each is a noun phrase rather than
  the form addressing you as "you", because a question in one voice answered by a prompt in
  another is what made the old wording read oddly.
- **An alternative is a line, not a move** — up to ten moves each side (`MAX_LINE_PLIES`), typed
  as "Nd5 Bxe7 Qxe7" with move numbers tolerated and stripped. An illegal move ends the line
  there, and the legal prefix is kept rather than the whole row being thrown away.

- **Every move of a line is judged, not the move it opens with.** The old rule read the
  first move alone, because the rest depends on the opponent playing along. That is true
  of what the line *commits* you to and was the wrong thing to hang a reading on: a plan
  that goes wrong at move four is wrong, and the form had nothing to say about move four.

  `lineSteps` pairs each ply with the position it is played from, and a reading is drawn
  under each one — your moves graded by `classifyMove` as they always were, their replies
  read and not graded, which is the rule the game's own moves already follow. So a line
  reads `Qf3?? +5.2 → −1.2 · Nc6 −1.2 → +5.0 · Bc4?? +5.0 → +0.1`, and where it falls
  apart is visible rather than implied.

  **The verdict is keyed by the position, not by the ply.** `ply:san` of a line's first
  move cannot tell two plies of one line apart, and the key has to now. The position is
  what the reading is actually *of*, so the same move reached by two rows, or by two
  entries, costs one search — on top of the engine's own FEN cache.

  It is more engine time, and that is the trade: a ten-ply line is ten searches instead
  of one, debounced and cached. The alternative was to go on showing a number about the
  first move of a plan nobody had checked.

- **The clock marks moves too, and it marks the ones the engine cannot see.** A
  blunder is what the engine objects to; a good move that took 39 seconds and left you
  with 10 is a bigger problem than the blunder it causes eight moves later, and nothing
  here said where that time went. `longestThinks` names the three you spent longest on,
  and they are offered in **Moves to take apart** beside the engine's own candidates.

  **Three, and a count rather than a threshold.** What counts as a long think is the
  control's business — 39 seconds is most of a 10+0 move and nothing in a 30+30 — so
  ranking inside the game asks the question without inventing a number that would be
  wrong in half of them. It is also why there is no filter: the three are per game, and
  a slice-wide "long thinks" would need exactly the threshold this avoids. The
  dashboard's `THINK_BANDS` still answer that question, in absolute seconds, where the
  Control chips are a press away.

  **Your moves only**, since a review entry is about a move you played — the same reason
  `analysis.moves` holds only yours. A move nobody timed is not in the running rather
  than ranked at zero, the rule every other reading of the clock here follows, and a tie
  goes to the move played **first**: two moves at 41s are equally long and the earlier
  one is the one that set up the shortage.

  **One chip per move.** A blunder you also spent two minutes on is one thing to take
  apart, so the engine's chip carries the duration rather than the move appearing twice
  under two headings. The clock's own chips carry no evaluation beside the duration,
  because there is usually nothing wrong with the move — which is the point of offering
  it: the question is what the time bought, not what it cost.

  **The gradient follows the seconds, not the rank.** The rank was tried first and lies
  about the quantity it draws: two moves at 21s against a longest of 22 are the same
  think, and shading them differently says one of them was more. `thinkStep` is a share
  of the longest in three bands, and the duration is printed beside it either way, so
  nothing rests on reading the shade exactly.

  **Cyan, because every other colour here already means something** — red a blunder,
  amber a mistake, violet the engine, sky a review, emerald a move that held. A fourth
  meaning on a hue already carrying one is how a move list stops being readable.

  `thinkPerPly` gained its fourth caller and lost a copy in the same move: the game view
  had the four steps written out inline, which is exactly what that function exists to
  stop — it was written because getting a think time off a game has a trap in each of
  them.

- **The review has no engine buttons of its own; the board has the engine.** The form
  carried two, *what do they play?* (their reply to your move, a pair at a time) and
  *engine's choice*. Both went once the game view's board got the same gear every other
  board has: it answers both, for any position you step to, and is turned on or off in
  one place. The readings under each line you write stay.

- **A variation goes into the review by double-clicking it.** `AddLineDialog` is the
  drill's, and *take the line from the board* under the rows went with it. `branchLine`
  reads the whole line from the game move it replaces, and it lands on that move's
  write-up or note. With neither, your move starts a write-up and theirs starts a note,
  since only your own moves are taken apart. It **saves that one move on the press** and
  neither scrolls nor moves the board: you are out on a variation and the next thing is
  usually another line. A move covered as a repeat has no lines of its own, and says so.

- **A line you ruled out is a line worth keeping, and it is not your answer.** "Nc6 does
  not work, they have Bxd4" is as much a part of a post-mortem as the move you should
  have found — it is the half of the calculation you got right — and there was nowhere
  to put it. Written in as an alternative it was worse than nowhere: the drill accepts
  anything you wrote down as *your* move, so a line you had rejected came back marked
  correct.

  `rejected` is the flag, two chips on the row — **would play** / **ruled out** — rather
  than a box to tick, because the default has to be visible: a row that said nothing
  would read as a move you are recommending, which is the confusion this ends. Absent
  means a line you would play, so every row written before this reads back as one.

  `playableMoves` is where the distinction bites, and only there: the drill's `proposed`
  list. Everywhere a line is merely *shown* — the write-up, the board's branches, the
  reveal — a rejected one is worth showing, which is the whole point of writing it down.

- **A row is kept because something was written in it.** It used to be dropped unless its
  moves parsed, so writing the reason first, or mistyping one move of six, threw the
  whole row away with the sentence in it — having flagged the problem in the form and
  then said nothing about discarding it.

  `text` holds what you typed when the line is not all of it, the same bargain the
  pattern form makes with a PGN that will not read: keep what was written, say what is
  wrong with it, let it be fixed. It is set only when it differs from the parsed line, so
  a row that reads cleanly stores nothing extra. `proposedHasContent` is the rule —
  moves, a reason, or text that does not parse yet — and only a row nobody touched is
  dropped.

- **A move saves on its own, and that needs a baseline.** A review is written one move at
  a time, and being made to commit all three to keep the one you have just finished is
  the wrong unit — the plan day's bargain and the exercise sheet's, for the third time.
  The whole document still goes over the wire, since a review is a field on the game;
  what makes a save *partial* is what is in it. `stored` holds the server's own copy and
  `saveMove` writes it with this one move put into it, so every other edit on the device
  stays a draft.

  A note with nothing in it counts as unsaved only when the server is
  holding one, or an empty card would ask to be written for ever.

  `dirty` became **derived** in the same move, and had to. The hand-held flag could only
  say that something was touched — typing a word and deleting it again left the form
  claiming unsaved work with nothing to save — and once one move can go by itself, "is
  there anything left" is a question only a comparison against the baseline can answer.
  The card carries a dot rather than the word, because on a review of three moves plus
  notes this is something you scan for.

- **The drill asks for the whole line, not the move it starts with.** Producing the first
  move of a four-ply plan is not the same as having the plan, and the drill used to stop
  there and reveal everything — so a line you could not continue counted exactly like one
  you knew. Now, when the move you answer with is one you wrote down and that line runs
  on, the reply **you wrote for them** is played and the card asks what you do about it,
  step by step to the end of the line.

  The caveat is the one that kept this out before, and it is handled by saying it rather
  than by refusing: the continuation depends on the opponent playing along, and here they
  play along because you said they would. So the board writes *the move you wrote for
  them* under the reply, instead of letting it pass as the engine's.

  **Each step is judged by the rule that judged the first**, against a search on that
  step's own position — one per step, fetched while you think. A move that is not the
  one your line plays but still holds is a pass, because that rule has never been about
  reciting; it simply ends the sequence, since you have left the line and there is no
  continuation of yours left to ask for.

  **The attempt is recorded once, and only if every step held.** That is stricter than it
  was and is the point: a position where you find the move and then lose the thread is not
  one you have learned. It does mean a line you wrote in detail is a harder card than a
  bare move, which is the honest consequence of having claimed to know more.

  `stepsAlong` walks a line into positions — your moves are its even indices, so a step
  is a pair — and stops where a stored line stops being legal rather than throwing, since
  a line is text somebody typed. Checked against every line in the account: 45 of them
  walk to 72 steps, all legal, each one asked from the side actually to move.

  The engine reading is **keyed by the position it was read for** and the one in force is
  derived from that, rather than cleared when the step moves — clearing it would be a
  synchronous `setState` in an effect, and it would also flash the previous step's number
  onto the new position for a frame.
- **Saved lines are nested in the move list**, under the move they replace, the way a board's
  analysis panel shows a variation — not under the board, where they were only visible while you
  happened to be standing on the branch ply, and easy to miss entirely. Every move of a line is
  its own button, so a line can be joined part way rather than only played from its start, and
  the reason you wrote sits under it as the commentary. Clicking one hands the controls to the
  variation; stepping back past its first move returns to the branch point, as do `⏮` and
  "leave the line" in the list's header. The clock and evaluation readouts hide while a variation
  is open, because neither belongs to a position that was never reached.
- **`betterMoves` has had three stored shapes** — a plain SAN string, `{ san, why }`, and now
  `{ line, why }` — and `betterMovesOf` converts the older two on read rather than migrating the
  documents, the same habit as the pre-game ratings and the variation tree.
- **Your alternatives are judged by the rule that judged your move.** Each legal one is
  evaluated — the position before it and the position it leads to, both at `REVIEW_DEPTH` so the
  two numbers are comparable — and run through the same `classifyMove`, so an idea that answers a
  blunder with another blunder is marked `??` right there in the form. It is the whole value of
  writing the alternative down: finding out the fix is also losing. Debounced and keyed by
  `ply:san`, on top of the engine's own FEN cache, so typing does not queue work.
- **A review can be a note with no entries.** A game where nothing went wrong still deserves to
  be marked as looked at, or it keeps coming back as unfinished business. `hasReview` therefore
  asks whether anything was written at all, entries *or* a note, and the form refuses to save a
  document that is empty of both.
- **A solved exercise is a drill card, and nothing else is.** A sheet of positions is
  written once and then sits there; the thing you actually want is to meet them again
  later. `isDrillable` is `solved && the line has moves`, and both halves matter — an
  exercise you have not worked out is one the drill would **spoil**, which is the whole
  reason the filter is on `solved` rather than on having a line, and an exercise ticked
  off in your head has nothing to answer against.

  **The line you wrote is handed over as the one proposed move**, which is why this cost
  so little: a `PatternLine` was always a position with moves on top of it and so is an
  alternative written in a review, so `lineFor`, `stepsAlong` and the whole follow-up walk
  arrive working. A four-ply solution is four questions, with the replies you wrote for
  them played in between.

  **It is judged against the solution, not against holding**, and that is the one rule
  that had to differ. A game position asks you to keep the game alive, so anything giving
  nothing away counts; an exercise asks you to find the idea, and these positions are
  usually winning already — under the holding rule you could decline the sacrifice the
  sheet is about, stay two pawns up and be told you were right. `judgeExercise` passes the
  move your solution plays and the engine's own first choice, because a position can have
  two answers and your write-up recorded one.

  The record lives in `drills` on the **guide**, keyed by the exercise's own id — the
  shape `drills` and `verdicts` already take on a game, where a `merge` write on a map
  field merges keys, so answering one exercise never clears the rest and the sheet editor's
  own writes never touch it.

  The reveal is what differs on screen: no move you played and no post-mortem of one,
  because there is neither. What there is instead is the write-up — the comment on each
  move and the note on the whole thing — withheld until you have answered for exactly the
  reason everything else is, because it *is* the answer.

  **The dashboard filters do not apply, and the page says so by not offering them.** They
  narrow a slice of games by site, colour, clock and date, and a position off a coach's
  sheet has none of those; leaving them in force would empty the sheet the moment you
  narrowed to blitz. So the count reads `3 positions from 1 sheet` and the link beside it
  goes to the sheets rather than to the filters.

- **The drill passes any move that holds, not the engine's first choice.** It would be easy to
  mark only the stored answer correct, and wrong: the whole method is about finding something
  that keeps the game alive rather than reciting a line, which is why the review form says the
  same thing. `judgeAttempt` labels which it was — your own alternative, the engine's move, or
  something else that gives nothing away — and all three count. Only a move `classifyMove` calls
  a fault is a miss, judged by the rule that judged the original mistake.
- **On screen it is a good move, never one that "holds".** In chess a move holds a *draw*,
  so `holds` on a winning shot read as faint praise. The code and these notes keep the word
  for *did not fall a band*, and stored fields with it, but anything drawn says **good
  move**, and a game you won without ever being lost is `kept control` rather than `held
  it`. Not *best*, because the drill passes any move that is not a mistake.
- **A drilled position opens with nothing given away.** The move you played, your alternatives,
  your notes and the tags are all withheld until you answer, since any of them would hand you
  the answer. The engine's evaluation is fetched while you think, so committing is instant.
- **Drill records live in `drills` on the game, keyed by ply**, not inside the review. A position
  the engine flagged and you never wrote up can still be drilled, and it needs somewhere to keep
  score; keying by ply also survives a re-analysis. `merge` on a map field merges keys, so two
  positions from one game never overwrite each other.
- **The cards are dealt rather than ranked, and the deal never re-sorts under you.** It
  was a total order — never-seen first, then what you keep missing, then the longest ago —
  and the ranking is right while the *order* was wrong: the same three positions opened
  every session and the tail of the queue was never reached at all. Variety with a bias
  is what a drill wants, so `drillWeight` is a share of the deal instead. A position you
  have never seen weighs 1; one you have seen weighs by how often you miss it, floored at
  `SETTLED_WEIGHT` so the ones you have settled still turn up occasionally rather than
  dropping out of the rotation; and getting it right *last time* halves it again, which is
  the one thing a rate cannot say — six right and one wrong reads the same whichever order
  they came in. Measured over 400 deals of ten new, ten settled and ten missed positions:
  new and missed take 96% of the first five cards between them, settled 4%, and 29 of the
  30 lead at least one deal.

  `shuffleByWeight` is weighted sampling without replacement, by the standard `u^(1/w)`
  key taken largest first — one sort rather than a loop re-normalising after each pick.

  It takes a **seed** rather than calling `Math.random`, and that is what keeps the old
  rule: the queue is built in a memo and read on every render, so an order that redrew
  itself would move the next card while you were looking at this one. A session's answers
  are still layered over the queue rather than written back into it, for the same reason.

- **The drill is one panel, because "what am I drilling" was being asked in two places.**
  The source chips, the engine switch and the readout sat in a box of their own directly
  under the filter panel — two controls meaning the same thing, a scroll apart, with the
  question split across them: which games up there, which set of positions down here. So
  the source is a **row**, under a *Which positions* group beside the three that read a
  game, and the panel's `meta` counts in positions rather than games, because that is the
  unit this page deals in.

  `scope` is what made that possible without a second panel. The exercise sources come off
  a coach's sheet, which has no site, no clock, no colour and no date, so the rows that
  narrow a slice of **games** are dropped — which is not the same as the page inventing a
  box of its own, and is why the source chips survive the switch.

- **Playing the move is answering.** There was an Answer button under the board and a
  *take it back* beside it, on the reasoning that an attempt is recorded either way it
  goes, so a slipped piece must not be able to count as a miss. In use the second press
  is the one nobody wants: you do not reach for a piece until you have decided, and the
  board is the one place you can see that you have.

  `submit` takes the move rather than reading the input state, because the board hands
  it over in the same breath as setting it and the state is not there yet. It also
  **waits** for the engine's reading rather than refusing — which is what the disabled
  button used to do, and the one thing the button was still buying. `readLines` is that
  read as a function, shared with the prefetch effect; `analyzeLines` is cached by FEN
  and line count, so asking twice costs one search. The move sits on the board with
  `judging Nf3` beside it until the search lands.

  It is an event handler and not an effect, which the first attempt was: calling
  `submit` from one is a synchronous `setState` in an effect, and the lint rule this
  codebase keeps saying yes to caught it. Waiting inside the handler is the better
  answer anyway — it keeps the whole of what happens when you play a move in one place.

  A move the engine could not judge **gives the board back**, since there is no button
  left to press again and that is the only way to try once more.

- **Every board can have the engine over its shoulder, and it is one setting.** A gear
  on the board turns it on: the lines above it, the bar beside it, and the depth
  climbing as the search runs. It lives on `MoveTreeBoard` rather than on a screen
  because the question it answers — do I want to be told — is about how you work rather
  than about where you are, so turning it on over a drill position leaves it on over a
  pattern's example and a model game. `lib/board-analysis.ts` is the store, read through
  `useSyncExternalStore` with a server snapshot of the default, the shape the folded panels
  already take.

  **Text and no arrows.** An arrow tells you where to look before you have looked, and
  every drill in this app is built on the opposite bargain — so the lines are written out
  and you have to read them. The bar is **White from the bottom** whichever way the board
  is turned, the eval graph's rule, so that it agrees with the numbers beside it rather
  than with the side you happen to be; and it is drawn on lichess's own curve rather than
  linearly, because a pawn is the difference between level and better where +8 against +9
  is nothing at all.

  The bar is a **sibling of the board in an `items-stretch` row**, so the board sets the
  height and the bar takes it at every width with nothing measured.

  `AnalysedBoard` is the lines, the bar and the board together, drawn by `MoveTreeBoard`
  and by the game view, which keeps its own controls and move list.

- **The engine reports as it searches, and a search can be called off.** Both were needed
  by the board above and neither existed: `analyzeLines` resolved once, at the end, and
  the only way to stop one was `terminateEngine`, which rejects everything in flight on a
  queue shared with the analysis run.

  `search` is the same job as a handle rather than a promise. `onProgress` fires once per
  depth — rank 1 is the first line of a new depth, so one emit carries the deeper best
  move beside the other ranks as they stood, and a render per `info` line would be five a
  depth for nothing. `cancel` takes a job out of the queue if it has not started and
  posts `stop` if it has, which ends it on the next node rather than killing the worker.

  **A cancelled job is not cached**, and that is the one thing that would have been
  quietly expensive: it stopped early, so its answer is shallower than the depth it was
  asked for, and caching it under that key would hand a depth-8 reading to everything
  that asks for 21 from then on — the depth trap this app spends most of its care on.

  `Candidate.line` carries the whole principal variation now, for **showing** a line and
  never for measuring one. Anything this app grades still walks the position a search at
  a time, because a PV is what the engine happened to be looking at when it stopped.

- **The engine is run while you are thinking, because that time is free.** A search is a
  second and a half; spent while you stare at the board it costs nothing, and spent after
  you press it is the whole of the wait. So the drill reads `PRELOAD_PLIES` of the best
  line ahead — your move, their answer, your answer to that and their reply — which is
  what `Show solution` reveals in its first two presses and what the forcing follow-up
  needs to ask its question. It warms the same FEN cache both read, so both are instant.

  It is **called off the moment you answer**. The queue is first in, first out, so a
  preload still running would put four searches in front of the one that judges your
  move — which is the one you are waiting for.

- **A miss asks before it tells.** Getting a position wrong used to put the whole answer
  on screen — the engine's pick, the line, the write-up — which spends the position: once
  the move is printed there is no second look. Now a miss shows the red box and their
  reply on the board, and two buttons. **Show answer** opens the answer in a green box.
  **Try again** puts the position back for another go that is **not recorded**, right or
  wrong: the first attempt is the honest one and it is already on the record, so a retry
  is practice (`retry` makes `finish` write nothing, and the banner says *not counted*).
  A find, a hold and *I can't find it* still show the answer at once — those asked for it.

- **A move that went wrong keeps its place, and they answer it.** The board went back to
  the position you were asked about, which is the one thing that cannot show you what was
  wrong with what you played. Now the tree opens on your move with their best reply on
  the board, which is usually the whole explanation, and the `??` stays pinned to the
  square your move landed on.

  The mark is the **caller's** to place rather than a function of the node under the
  cursor, which is why `MoveTreeBoard` takes a `badge` and not a `badgeOf`: the refutation
  is played straight away, so a mark that only showed while you stood on the move that
  earned it would never be seen at all. It goes the moment you walk off that first move,
  since it is not about any other.

- **A forcing line is asked for even where nothing is written.** The first move of a
  combination is not evidence that you have it — half the point of a sacrifice is the move
  after the recapture — and a card with no review line stopped at the first move because
  there was no line to walk.

  So where the reply is forced and **exactly one move holds** after it, that move is the
  next question. "Exactly one" is `holdingMoves`, the rule that decides a position is
  `sharp` and the rule that judges the answer, so the drill can never ask for a move it
  would not accept. A position with a choice ends the card, which is right: there is
  nothing single to ask for. `MAX_FORCED` caps it, since a drill that can ask fifteen
  questions off one card is one nobody finishes.

- **Once it is answered, the board is an analysis board.** A card you got wrong is a
  position you have not understood, and the thing anyone does with one is push the pieces
  around it — try the move you nearly played, step back, see what they have. Until this
  it was a picture of the position with the answer written beside it, and understanding
  it meant opening the game in another tab.

  It is `MoveTreeBoard`, the board every line in this app is played on, so the branches,
  the move list, `◀` and `▶`, *remove this move* and *promote the line* all arrive
  working — the fifth screen to be handed that board and the fifth to need nothing built.
  Only once answered: a board you can play on before you have committed is a board you
  can try the answer out on, which is the one thing a drill must not offer.

  The tree is **null until something is put on it**, so the position it starts from is
  read when it is needed rather than captured at mount. A card can walk several steps
  before it is answered, and the position to analyse is the one you ended on.

- **The solution is played out, not named, and into the same tree.** Being told the
  engine's first move does not explain a position you got wrong: what you want is what
  happens *after* it, which is the half a write-up usually has nothing to say about. So
  **The line** walks the engine's own moves onto the board — your move, then their best
  reply and your answer to it, as far down as you press.

  It is `addLine`d into the board you are analysing on rather than drawn over the top of
  it, and that is what makes it worth having: stepping back through the solution,
  branching off it and playing on from the end of it are the board's own controls rather
  than three things built here. `addLine` follows a move already in the tree instead of
  adding it again, so a line you had played by hand and the engine's own line are one
  line where they agree — checked on a real card, where `6. Nxe4 d5` played by hand took
  the walk's first two plies and grew `7. Bb5+` on the end.

  `refutationStep` is how far a press goes: one ply the first time,
  because that is usually the whole of it, and a pair after that so the walk always lands
  on *their* move rather than leaving the answer hanging on your own. A search per ply
  rather than one search's principal variation, for the reason every other number here is
  read at `ENGINE_DEPTH`.

  Nothing is stored. It is a study aid, and
  losing it when you move to the next position is right.

- **The panel is a draft, and Apply is what deals it.** Every other filter in this app
  narrows as you press, which is right when what is being narrowed is a **list you are
  looking at**: you press, the list is shorter, you look. Here the press re-deals, and the
  card you are in the middle of is replaced by whichever one the new shuffle put first —
  so pressing a chip to see what it would give you costs you the position you were
  solving.

  So the rows are a draft and the button commits them: the queue, the address bar and the
  card you are standing on, together. `applied` holds the committed source, game filters
  and card rows, and the deal is derived from **it** rather than from the panel. That is a
  second pass over the games and it is worth it — the alternative is a snapshot of the
  deck held in state, which is one more copy of the truth to keep in step with the rows
  that produced it.

  The second pass is cheap because **a card has no position until it is on screen**.
  `buildDrillCards` returns `UndealtCard`s and `dealCard` replays the one game behind the
  card in front of you: the counts, the filters and the deal never read a position, and
  replaying every game to give them one held the page for nine seconds over 1,794 games.
  All 4,834 cards now build in 70 ms. Apply is also a transition, so the button spins and
  says `Dealing…` through whatever wait is left.

  **Nothing is dealt until Apply.** The page opens on the panel and its counts alone, with
  no position and no board: a drill over everything is the deal nobody asks for, and
  building it — every card off every game, then the board and the engine — was the wait
  on the way in. `applied` is null until the first press, whatever the address carries:
  the address is the panel, so a reload or a link restores the rows and still waits for
  Apply.

  **The chip counts stay on the draft**, which is the point of the split rather than a
  consequence of it: a chip says what pressing it would give you, and after a press the
  panel has to go on answering that question about the slice it is now describing. So
  `available` is derived from the panel and `dealt` from `applied`, and the button carries
  the figure where the two meet — `Apply · 6 positions` is what you would be dealt.

  **The filters are in the query string**, like every other dashboard's, and written as
  you press, the dashboard's rule: `writeDrillFilter` and `readDrillFilter` put the
  page's own rows beside the game filters, so leaving the page and coming back finds the
  panel as you left it. It was written from what was applied, which left the address bare
  until the first Apply and lost a half-set panel on every reload. An unknown value is
  dropped on read, the rule every filter here follows.

  **Played in is the mistakes page's row, asked of a card.** `phaseOfCard` reads the
  move's number against your own `gamePhases`, the same lookup `phaseOfMove` makes for a
  mistake row, so "only endgame positions" is the endgame you defined. It travels as
  `played` rather than `phase`, which is already the dashboard's *Ended in* — the one
  asks how long the game lasted, this asks when the move was played. A position off a
  coach's sheet has no game, so it is dropped by the row rather than guessed at, and the
  row is hidden on those sources like the others.

- **An exercise's solution is hidden once there is one.** The card opened on the moves and
  the notes, which spoils the position you opened it to solve. `ExerciseBody` decides it
  once, on mounting, so closing a card hides it again and typing a first solution does not
  make the form vanish. The board while hidden is a scratch one: its moves are kept nowhere,
  so trying something can never rewrite the answer, and it has no engine. The tags are
  hidden with the rest, since `fork` is half the answer.

- **An exercise carries the mistakes' tags, by id.** The same vocabulary and the same chips
  (`TagFilterRows`), so a fork you missed and a fork off a sheet are one word. Deleting a
  tag takes it off exercises as well as reviews. `removeTagsEverywhere` takes **all** the
  tags being removed at once: one at a time, the second write put back a copy of the review
  still holding the first. It leaves a sheet's `updatedAt` alone, or a sheet being edited on
  another device would lose its draft.

  In an address the exercise tags are `about` and not `tags`, which is the moves filter's.

- **Play from here: a position you had, played on against Maia.** Being told a position was
  winning is not the same as winning it. `PlayFromHere` is one button in two places — on
  the review board for whatever is on it, your own lines included, and on the drill card,
  before you answer as well as after — and on an exercise, where the tries are `practice` on
  the sheet, the shape they have on a game. Until the answer is shown the set-up does not say what the position was worth,
  which is part of the answer.

  **Maia-3, in the browser, and no search.** It is a network trained to play the move a
  Lichess player of a given rating would, 600 to 2600, so it errs the way people do where a
  weakened Stockfish errs at random. The 5M model is 22 MB, fetched on the first Start and
  kept in Cache Storage under a versioned URL; a move takes about 30 ms, in
  `maia.worker.ts`. `maia3-js` asks for the whole of `onnxruntime-web`, so the bundler is
  pointed at its plain WebAssembly build. Moves are drawn from its distribution with the
  bottom tenth cut off, so a second try is a different game. The model is AGPL-3.0, which is
  fine while this repository is public and is the thing to look at if that changes.

  **Stockfish is the other opponent, for being punished rather than played like a person.**
  `stockfishBot` in `lib/maia.ts` wears Maia's interface over `analyzePosition` at
  `ENGINE_DEPTH` — the shared engine, its queue and its cache — so a try against it is
  the same game record with `bot: 'stockfish'`, and replaying a try is the same game
  every time. Leela was asked for and is not here: there is no maintained browser build
  of lc0, and its networks are tens of megabytes on top.

  **The engine says when the game has changed hands, so a bot's gift is not technique.**
  The starting position is read once at `ENGINE_DEPTH`, and every position on your turn
  after that. `practiceVerdict` compares the bands: a winning or better start gone level
  or worse is a **draw**, any start not already lost gone losing is a **loss**. It only
  alerts — an amber line with **Claim draw** (`adjudication`) or **Resign** — and the game
  goes on if you ignore it. Full depth is the guard against a spike in a sharp line; the
  alert keeps the worse of what it has said until the game is started again, so a bot
  handing the position back does not take it away. Read on your turn rather than after
  your move, so it never queues behind Stockfish's own search of the same position.

  **It moves as soon as it has one.** It was made to wait as long as a person would, so
  that it could lose on time, and waiting for a move that is already decided is dull. The
  clock is there for yours.

  **It covers the page rather than being one.** A `<dialog>` the size of the window, so the
  drill's deal and the review's board are where you left them. The position is kept as it
  was when the button was pressed. Escape and a phone's back gesture do not close a game
  being played; a reload does lose it, and the browser asks first. **← Back** at the top
  always leaves, asking once mid-game, and a game left unfinished is not kept as a try.

  **`lib/practice.ts` is the game and takes the time as an argument**: every function
  returns a new game, and the screen says what happened and when. `checkFlag` runs before a
  move is taken, so one made after the flag fell does not count.

  **Claim win ends a game you have already won.** Practising a Lucena meant playing out king
  and rook against king every time. Once Maia has only its king and you have a queen, a
  rook, bishops on both colours or a bishop and knight, the button counts it as a win, and
  the try says `claim`. Only on your turn, since on Maia's the king may be about to take the
  piece. A pawn does not count: promoting it can be the thing you are practising.

  **A pattern's boards have it too**, under every example and every changed position, so a
  ladder mate is saved as a FEN and then mated. The tries are `practice` on the pattern, and
  `updatePattern` leaves them alone. `LineBoards` takes it as `playFrom`, which a study's
  boards do not pass.

  **A try is not a game.** It starts half way through and is against a bot, so it is
  `practice` on the game it came from, keyed by when it started — a map, so a `merge` write
  adds one without reading the rest — and nothing that counts results can see it. Tries are
  tied to a position by its FEN. A win with a move taken back says so. A try in the list
  opens on a board under it, built from its stored `moves`, to step through with the
  engine's gear; what is played on it there is scratch and kept nowhere.
  **Analyse the game** on the result does the same for the one just played, from its first
  move, in place of the moves written out. A drill's older games open from its row in the list.

- **A tap picks a piece up, and the press had already done it.** The board selects on the
  press, so a drag has something to carry, and the click that followed found the piece
  selected and put it down: click-to-move did nothing on any board in the app and only
  dragging worked. `wasUp` is whether it was already up when pressed, which is the only
  case a click should put down.

- **A board can be told it has no business with the engine.** The analysis setting is per
  device and deliberately global: turning it on over a drill leaves it on over a pattern's
  example, because the question it answers is how you like to work. A daily game still
  being played is the one position in the app that is not somebody's finished game, and an
  engine beside the board you are choosing your move on is not an aid, it is the end of the
  game. So `engine` on `MoveTreeBoard` hides the gear, the bar and the lines and runs no
  search, and the daily page passes `game.finished`. It is the screen's answer to whether
  the position may be read, not the user's to whether they want it read — which is why it
  is a prop rather than a second setting.

- **The card is one column, and the board is on top of it.** It was a two-column grid
  with the board capped at 22rem beside the prompt — which made the thing the screen
  exists for the smaller half of it, and put the Answer button to the side of the
  position it is about rather than under it. Everything is below the board now: the
  prompt, the button, the verdict, the engine's move and the write-up.

  **A board is square, so the width alone cannot say how big it is.** At the width of
  the card it would be taller than the window and the button you press would be below
  the fold, which is the opposite of what making it bigger was for. The cap is what the
  **window** has left once the prompt and the controls have their room —
  `min(100%, 100dvh - 22rem)` — so it is about 28rem on a wide short desktop and simply
  the full width on a phone, where height is the dimension there is plenty of.

  The block under it is not capped to the board's width. It is centred over a
  left-aligned column either way, and the write-up's own rows — a line beside the reason
  it is there — want the room.

- **Learn can be dealt from one game.** `game` on `Filters` (`?game=`) narrows any slice
  to one game id. No row sets it: **Learn from this game** on an analysed or reviewed game
  links to `/learn?game=…`, as does the target beside ✎ on every row of the mistakes list, and it shows as a removable pill like any other filter. The
  game view stays; this is the drill's way through the same mistakes.

- **There are no saved slices.** The drill had them — *threw a won game* set the source,
  the game filters and the moves rows in one press — and they went unused; the pills
  saying what is on did the job they were for. A chip that is on stays pressable at zero
  (`disabled={count === 0 && !active}`), since a filter restored from the address can be
  on with nothing behind it.

- **A mistake is written up where it is met.** The drill is the moment the write-up is
  cheapest: you have just been put back in the position, tried something and been told
  what it was worth — which is the whole of what the review form asks you to reconstruct
  days later. Until this existed the only way was to leave the drill, open the game, find
  the move and start again, and a write-up costing a page change is one that does not get
  made.

  **Its boxes are the review form's boxes.** `EntryQuestions` is the three written
  questions — labelled, multi-line and resizable — and `ProposedMoves` the line rows with
  *would play* / *ruled out*, both drawn by the game view and by this form, so the two
  cannot drift. Both read every ply of a line with `useLineVerdicts`, the one debounced
  engine pass over the lines, so a line gets the same readings in a drill as on the game.

  **It is the review form's own card.** `MistakeEntryCard` is one mistake taken apart —
  the questions, the lines with their readings,
  the tags, the links, the repeats, *hard to find* and the depth-21 reading of the move
  in its header — and the game view renders it per entry while this form renders it for
  one. What differs is only how each saves, which comes in as `actions`: the game view's
  unsaved dot, per-move Save and Remove, against this form's Save, Cancel and Remove.
  `entryDraft`, `blankEntry` and `entryOf` are the one conversion between a stored entry
  and the card, so the two cannot write different shapes. The form adds one thing the
  game view has no use for, *use Nf3, the move you just played*, through `afterLines`.

  `saveReviewEntry` is the write, and it is the per-move Save one screen along: one entry
  put into the copy of the review the card was handed, everything else left exactly as it
  was. A review left with no entries, no game note and no move notes is **deleted** rather
  than stored empty — `hasReview` asks whether anything was written at all, and taking the
  last entry off here is precisely how a document of three empty fields would otherwise
  come to read as a game that had been looked at.

  **A star needs no write-up.** It is a field on an entry, and it used to appear only once
  something was written — so marking a position worth meeting again cost the four
  questions and a tag. A move starred with nothing else on it is an entry of its own
  and `isBlank`, so it is **not a review**:
  `writtenMistakes` leaves it out of `hasReview`, the move list's reviewed marks and the
  `from my reviews` deal, so starring a move does not make a game read as looked at or
  take it off the review queue. In the drill the star sits beside *Write this one up* and
  saves on the press; taking it off a star-only entry removes the entry rather than
  leaving an empty one.

  **Tags alone are a review**, unlike a star: they are what the Mistake database counts
  and the moves filter narrows by, so a tagged move reads as looked at.

- **A line on the drill's board goes into the write-up by double-clicking it.** Once the
  answer is shown, the board holds lines you have already played out, and writing one down
  meant spelling it again in the box underneath. A double-click on any move in the list
  opens `AddLineDialog` with the whole line that move is on, and **Would play** or **Ruled
  out** adds it. Pressing a move in the dialog ends the line there, since the tail of a
  line you were pushing around is often not part of the point.

  With the form open it is one more row, saved with the rest; with it closed it saves on
  the press, like the star. `withLine` in `lib/review.ts` is the one rule for every button
  that adds a line: the first empty row or a new one, and a line already there is not
  added twice but takes the kind it was just given. Not on an exercise, which has no
  review, and not while a miss is still keeping its answer back.

- **What is written is laid over the games, never into them.** Writing a review back into
  the page's `games` would rebuild the deal: a write-up is what puts a position in the
  `reviewed` source, so the queue would gain or lose a card and every later one would
  shift under the card being looked at. The session's answers are layered for the same
  reason. The card reads the live entry for **display** — a reveal still printing the
  version the queue was built from would be arguing with the form directly above it — and
  goes on judging against `card.proposed` as the deal found it, because a line added half
  way through a card must not change what the move already played was worth.
  Going round again takes a fresh seed, which is what asking for another pass means.
- **A star on an entry is you writing yourself a sheet out of your own games.** Every
  reviewed move is already drillable, so this is not about whether a position *can* be
  asked — it is about the handful you would set yourself, and `/learn`'s `from my starred
  moves` draws on those alone. It sits in the entry's header beside the move and the
  evaluation, because it is a judgement about the whole entry rather than one of the
  questions in it, and it is drawn as an SVG rather than set as ★, the board's own lesson
  about glyphs: the filled and hollow states reading apart is the entire control.
  `StarToggle` is that control once rather than twice, since a sheet of exercises carries
  the same mark — a hue meaning two shades of one thing is a mark you have to stop and
  read.

  `starred` is written **only when true**, the rule every optional field here follows —
  an entry nobody starred stores nothing, reviews written before the field existed read
  back as unstarred, and an `undefined` value would reject the whole document. It is read
  by `buildDrillCards` and nowhere else, so nothing that counts a mistake can see it: a
  star says what you want to practise, not what went wrong.
- **"Hard to find — no clear way I could have seen it" is the escape hatch, and it is not a
  shrug.** It sits last in an entry, after the tags, because it is the conclusion you reach once
  you have tried to name the pattern and found there isn't one. The wording deliberately says
  nothing about the engine being right: the question is whether *you* had a way in. The entry is
  stored and then left out of everything that counts: `trainableMistakes` drops it, so it reaches neither the tag
  table nor the tag filter, and `buildDrillCards` subtracts it in *both* modes — the engine still
  flags the move, so drilling `all` would otherwise hand it straight back. Those two using the same rule is what makes a row in the table and
  the games behind it the same set.
- **A move links to patterns and studies by id, not by tag.** A tag is a word the
  Mistake database counts; a pattern or a study is a document you wrote, and a name used
  as a tag broke the moment it was renamed. So an entry carries `patternIds` and
  `studyIds`, written only when non-empty, picked in `MoveLinks` — two sections folded by
  default, since most moves link to neither, on the game view's review form and on the
  write-up form the drill and the mistakes dialog share. Each section reads its list only
  once opened, once per page. A link alone, like tags alone, is a complete entry, and it
  stops an entry being star-only. The tag picker no longer offers patterns; a pattern name
  already on an entry stays shown so it can be taken off, and `gamesTagged` reads both, so
  the pattern page's games keep the old ones. The note below is the shape this replaced.

- **A pattern's name is its review tag.** That one decision is what connects the two
  halves: the tag table, the tag filter, the export and the drill all work on strings
  already, so a pattern becomes something you can count and filter by without any of them
  learning what a pattern is. Only two places know the difference — the review form offers
  your patterns as their own group above the fixed vocabulary, and `tagGroup` calls them
  `Pattern` rather than `Your own` when it is handed the names. The cost is that renaming a
  pattern leaves the old name behind on reviews already written, where it survives as an
  ordinary free tag; rewriting it everywhere would be a write per affected game, and the
  old name is still true about what you thought at the time.
- **The essentials method is a section of a write-up, not a document beside it.** It was
  built as its own type, and the first real use broke it: one idea — Anastasia's Mate —
  came out as two documents, the thirteen method points in one and the board position in
  the other, with the name, kind, motif and openings typed twice and nothing keeping them
  in step. Neither half was the thing.

  So there is one document again. `essentials` is an optional field on it, present only
  once something has been answered, and `hasMethod` is what every screen asks instead of
  a type. The form folds the four questions away behind **+ Answer the essentials** until
  wanted, which is the original reason the sections were kept short — a form opening with
  eight empty boxes is eight boxes left empty.

  The question the old type was really being asked is "which have I taken apart", and the
  finder answers it directly now: an **Essentials** filter of *answered* / *still to do*,
  with no second copy of the idea to keep in step. `type` and `patternIds` are read as
  nothing and deleted on every write, via `PATTERN_RETIRED_FIELDS` — the habit `main`
  established.

- **The method's questions are a table.** `ESSENTIALS_SECTIONS` carries the key each one
  writes to, how the method numbers it, the prompt — which is also what the form shows as
  a placeholder and what the page leaves out when a question is unanswered — and, since
  the study page was rebuilt, how it looks: a `tone` and a `short` heading. The form and
  the page both render the table, so a question cannot be asked on one screen and missing
  from the other, and a fifth question arrives with its own appearance rather than falling
  through to a default nobody chose. The third question splits into `3a` and `3b` — what breaks
  the combination and what it survives — as two fields rather than one flagged list,
  because they are read as two lists and written at different times: you find what breaks
  it first, and what it survives only once you have tried.

- **A pattern's kind and motif became tags, and the old fields are left where they are.**
  Five kinds with a motif list under one of them was the studies' `kind` mistake again: a
  filing system chosen before anything was filed, where a mate that is also a tactic had
  to pick. So a pattern carries `tags` — ids from `patternTags` on the user document, kept
  at `/patterns/tags` — and everything the study tags do, they do: rename once and every
  write-up follows, removal cascades and says how many first, colours, the maintainer's
  order on every row, a finder row that narrows by **all** of them.

  It is **the same machinery and not a copy**. `lib/study-tags.ts` takes anything with
  `tags`, `TagVocabularyEditor` is the one maintainer screen both lists render, and the
  pattern list is a second field beside `studyTags` because the words a pattern is about
  are not the words a study is about.

  `kind` and `motif` are **legacy and inert**: not shown, not written, not cleared, and
  not offered for adoption, since starting the vocabulary from the old fixed list would
  bring the fixed list back. The one thing the kind did beyond filing was make an opening
  write-up drill its lines; `drillsItsLines` asks whether the write-up is filed under a
  saved opening instead, and still honours a stored `opening` (or `development`) so a
  write-up that drilled its lines goes on doing so.

  The notes below on kinds and motifs describe the shape that was replaced.

- **Mate is a kind, not a motif.** It began as a motif group under Tactics, which buried
  a named mate among the forks and pins — and a sub-tag could only ever repeat what the
  write-up is already called, since "Anastasia's Mate" names itself. There are dozens of
  named mates and no fixed list could hold them, so the *kind* says it is a mate and the
  *name* says which. `mate` is therefore the one kind that offers no motifs at all, and
  it sits next to Tactics in the order because that is where you look for it.

- **A motif says which tactic it is, and it is not a tag.** `kind` is a short list because
  "a pattern you cannot file under one of them is usually two patterns", and that
  reasoning does not carry down a level: a fork, a pin and a deflection are all tactics
  and all different things to train. So `MOTIFS_BY_KIND` is a longer vocabulary, grouped
  the way `TAG_GROUPS` is so the names stay scannable, and keyed by kind — only tactics
  offers any, and a kind with none shows no picker rather than an empty row.

  It is deliberately **not** a review tag, though the name is. A name says which idea you
  reached for; a motif classifies it, and tagging a mistake `fork` would put a
  classification into the Mistake database competing with the write-up you actually
  wanted to point at.

  A motif its kind does not offer is dropped on read, not shown — the case that produces
  one is a document re-filed from tactics to endgame, and the form clears it on that
  press for the same reason. Both, because the read has to hold for a document that got
  one some other way.

- **The overview is a finder, not a wall of cards.** It was a heading per kind over a
  three-across grid, which reads well at four write-ups and becomes a page you scroll
  past at forty — and by then the question is "where is the one about back rank mates",
  which is a search rather than a scroll. So: a search box over the name, the motif and
  the conditions, and chips for the kind, whether the essentials are answered, and the
  motif. The list underneath is one column of rows rather than cards, because twelve
  cards is a screenful where twelve rows is a glance, and it is sorted by kind with the
  kind as a badge, so browsing everything still reads grouped without headings to scroll
  past.

  **It is the dashboard's filter, and not a second idea of what a filter looks like.**
  It was a box of its own with its own label column, its own Reset tucked beside the
  count and its own ideas about spacing — the same job done differently two clicks away.
  Now it is `Panel` with the title, the meta and the one Reset in the heading, and
  `FilterGrid` with `FilterRow` inside it, so the search box, the kind, how it is written
  up and the motif are rows of the same table the games and mistakes dashboards draw.

  **A chip that would give you nothing is disabled, never removed**, and what a row
  offers is read off everything you have written rather than off the slice in front of
  you. Measured against the slice, chips appeared and vanished as you typed in the box —
  a control that rearranges itself while you are aiming it, which is the opposite of
  something you can press twice without looking. The counts are still taken, with the
  *other* rows in force but not the row's own, and they decide which chips are dead and
  what the tooltip says; they are not drawn, for the reason they came off the mistakes
  page. Changing the kind clears the motif, since a motif belongs to a kind and would
  otherwise leave a filter on that nothing could match.

  The four live in the query string, like the dashboard's, so a narrowed list is a link
  and Back from a write-up returns to the slice you came from. An unknown value is dropped
  on read rather than passed through, so a hand-typed URL cannot invent a category.

- **A row says which description it carries, and the four questions say how far.** The
  list reported `12 points` where a write-up had been taken apart and said nothing at all
  where it had not — so the state you were actually looking for, *this one still needs
  doing*, was an **absence**. An absence reads as the row having nothing to report, which
  is why finding the ones still to improve meant opening them.

  `describedBy` is the fact, derived and never stored: the method where it has been
  answered, the conditions where it has not, and `nothing yet` where neither is written.
  It names the method even on a write-up that also carries conditions, because that is
  the one the page will show — switching how something is described deletes nothing, so
  the row has to say which half is live rather than which halves exist.

  The mark is `1 2 3a 3b`, the method's own numbering out of `ESSENTIALS_SECTIONS`, lit
  where there are points under it. A yes would have done for the question asked, and this
  costs nothing more and answers the next one: three lit and one dark is a write-up whose
  boundaries are half written, and 3a and 3b are the two the drill is built out of. They
  are deliberately not coloured by the section's own tone — four hues on a row you scan
  is four things to decode, and the rose and emerald belong on the study page, where the
  distinction is the lesson.

  Beside them, one column with one meaning: what the description amounts to. A write-up
  taken apart reports its points and one that has not says which basic it carries, since
  the figure and the fallback are the same answer at two depths and a column that went
  blank on a third of the rows would read as a gap rather than as a state. The chips in
  the **Written up** row are the same three words, so the thing you spotted is the thing
  you press.

- **An example is a game pointed at a move, or a position with moves on top of it.** The
  second is the common case for a tactic and had nowhere to go: you have the position and
  not the game it came from. `startFen` is one optional field on `PatternLine` rather than
  a second shape, so the board, the card and the tree branch on nothing at all — and the
  move tree has carried a `startFen` since it was written, with `fromPgn`, `treeFromMoves`,
  `colorAt` and `moveNumberAt` all already taking one. The editor offers the two as two
  buttons, because pasting a game and pasting a position are not the same thing to do.

  **A position with no moves on it is a complete example**, which is why `lineHasContent`
  counts a `startFen`: without that the thing this was built for would be dropped silently
  on the way to Firestore. A FEN that will not read keeps the text and says so, like the
  PGN beside it, and `lineTree` falls back to move one rather than throwing — it runs in a
  render, and a hand-edited document must not be able to take the page down.

- **`patternBody` is the writer, and `PATTERN_OPTIONAL_FIELDS` is why.** The same job
  `studyBody` and `planBody` do: an `undefined` value rejects the whole document rather
  than the field, so every optional field is set or left out and never assigned. An update
  *merges*, so a field nobody writes any more just stays — the trap `main` already fell
  into — and a tactic re-filed as an endgame would keep a motif to be read back the moment
  it was a tactic again. `updatePattern` therefore clears every optional field the body
  did not set.

- **A write-up has one description, simple or detailed, and picks which.** Conditions and
  the method answer the same question at two depths, so a form offering both is a form
  with one of them left empty — which is exactly how it looked. A chip pair chooses, the
  default is read from what is already written, and the page shows the method where it
  has been answered and the conditions where it has not.

  Switching **deletes nothing**: the other shape stays on the document, and the form says
  so in a line rather than letting text vanish without a word. That is the difference
  between choosing how to describe something and throwing the other description away.

- **The example editor holds its cursor as moves, not as node ids.** Every edit there
  writes the line back out and the tree is rebuilt from that PGN on the next render —
  and `fromPgn` mints a fresh random id for every node it reads. So a path of ids was
  stale the instant you played a move: the board found nothing at it and fell back to
  the start position while the controls went on pointing at where you were, and you had
  to step home and forward again to see what you had just played.

  `sansAlong` on the way in and `pathOfLine` on the way out, so the cursor is expressed
  in the one thing a PGN round trip preserves. A cursor whose moves no longer exist —
  the PGN was edited under it — falls back to where the line opens rather than throwing.

  **The game view needed the same, and it believed it did not.** It keeps an edited tree
  in state, so its ids survive an *edit* — but saving the review or the lines replaces the
  game, and `gameTree` builds the tree again with fresh ids. A path of the old ones
  pointed at nothing, and the board went back to move one after every save. It holds the
  moves now too (`movedSans`), read back with `pathOfLine` against whichever tree is in
  force; a move that just grew a new tree is read against that one.

- **The long pickers are folded until asked for.** The openings list is every line you
  have saved — sixty-odd — and most write-ups are tied to none, so it was the tallest
  thing on the form and about something the write-up had nothing to do with.
  `+ Link to an opening` reveals it, and it opens by itself on a write-up that already
  links to one. Decided once in a lazy initialiser, never derived per render, or it would
  fold away under your hands as you cleared the last link — the rule a finished plan week
  already follows.

- **A point is numbered by the list, so numbering you typed is taken off when drawn.**
  The method's own write-ups come numbered — `(I)`, `(II)` — because that is how the page
  you copy from sets them out, and printing them inside a numbered list reads `(i) (I)`.
  `pointText` strips a leading numeral at the point it is drawn rather than on the way in,
  so what you typed is what is stored. Only a numeral, never a bare letter, or a point
  beginning "A piece on c4" would lose its first word.

- **A pattern's line is a whole game pointed at a move, not a position.** A FEN would have
  been less to store and would have thrown away the two things worth keeping: how you get
  there, which is what tells you a pattern is coming, and what it was worth afterwards.
  That still holds for a *game* example, which is why the PGN is kept whole; `startFen`
  above is the other case, where there is no game to keep.
  `startPly` is only where the board opens — every line steps anywhere in the game from
  there, and `⏮` returns to the pattern's own move rather than to move one, because that
  position is why the line is there at all. A board editor was the alternative and is
  strictly more work for strictly less: these patterns come out of games you played.
- **A pattern has examples, and none of them is the main line.** It held a `main` line
  beside a list of `examples`, which quietly borrowed the shape of an opening — where a
  main line is the one everything else is a variation of. A pattern is not an opening: an
  endgame idea has no main line at all, and even for an opening pattern the first game you
  happened to write up is not the canonical one. So there is one list, the first entry is
  first only because it was added first, and every entry can be removed. `normalizePattern`
  folds an old `main` in as the first example on read; `updatePattern` has to `deleteField`
  it, because an update merges and a field nobody writes still sits in the document — it
  would be put back at the front on the next read, so a line you had just removed would
  reappear.
- **A line is annotated move by move, and the annotations are a list.** A pattern's note
  says what the line is for; what is worth saying about one move belongs to that move.
  Comments are keyed by how many half-moves have been played — `7` is the seventh of them,
  `0` the position before anything — rather than by the move itself, because the same move
  can appear twice in a game and the two are not the same thing to say. They are shown as
  a list beside the board rather than only the one for wherever you happen to be standing:
  a line's annotations are what you came to read, and finding them by stepping through
  eighteen moves is not reading. Clicking one puts its move on the board, and the move
  strip under the board marks the same moves with a dot, so the two directions meet.
- **A pattern's line is a tree, like everything else that is a line.** It was
  `moves: string[]` with comments in a map keyed by half-move, read by `LineBoard` —
  which could hold one line, no branches, and had its own cursor. The PGN is the
  authority now, because it is the only field that could ever hold a branch, and
  `lineTree` reads it; `MoveTreeBoard` draws it, so a pattern board gained move input
  and variations at the same time as the game's did, and `LineBoard` is gone. A
  pattern usually has an "if they play this instead" in it and there was nowhere to
  put one.

  Comments moved onto the moves, which is where PGN has always put them and the only
  place that still means something once a line can branch — ply 7 names one move on a
  line and several on a tree. Old ones are grafted onto the main line on read and
  dropped on write, the same habit as `main` folding into `examples`; leaving them
  would have the next read graft a stale copy back over the top.

- **The board's cursor lives outside the board.** `useLineCursor` is a hook rather than
  state inside `LineBoard`, because whoever shows or edits a move's comment has to know
  which move is on the board. That is what lets the commentary sit beside the board in the
  reader and under it in the editor, instead of both being squeezed into the board's own
  column. `moved` stays null until you actually step, so while you are still pointing a
  line in the editor the board follows `startPly` as you change it.
- **A pattern board is read at the size you would study at**, with the commentary
  beside it — and the split waits for `lg` rather than `md`. At tablet width a
  two-column row squeezes the board back to the 20rem it was before it was made bigger,
  which is the opposite of the point, so below that the commentary stacks underneath.
  26rem rather than 28 on the study page, which buys the answers beside it a readable
  measure; checked at a 390px container, where it collapses to one column and the board
  takes the full 358px with nothing overflowing sideways.

- **The write-up is a study page, and the board is pinned to it.** It was four boxes of
  prose stacked above the board, so the position — which every one of those sentences is
  *about* — was a scroll away from the sentence describing it. "White Knight covers g6 and
  g8" is a claim you check by looking, and you could not look and read at once. The board
  now sits in its own column and stays put while the answers scroll past it, which is the
  whole of what made the old page hard to study from.

  **The two halves of question 3 are coloured against each other**, rose for what breaks
  it and emerald for what it survives. They were two identical grey boxes distinguishable
  only by reading the heading, on the one page where that distinction is the entire
  lesson — knowing the edges is what separates a pattern you recognise from one you can
  find. The tone comes off the sections table, not a switch on the key.

  Several examples are **chips over one board** rather than a column of boards. Three
  boards down a page is three things to scroll past to compare two of them, and the
  question a second example answers is "what does this look like somewhere else", which
  is a swap rather than a list. A write-up with no method shows **Take this one apart**
  in the space the answers would fill: an empty column beside a board reads as the page
  saying there is nothing more to know, when the truth is that nobody has written it
  down yet.
- **When a pattern applies and where it turns up answer the same question**, so they sit
  on one row above the board rather than one on each side of it, and the openings are
  pills: two underlined links side by side read as one long name. The row wraps rather
  than being a two-column grid, so a pattern carrying only one of them gets the whole
  width instead of half and a gap.
- **Each line carries its own orientation.** A pattern nearly always belongs to one side —
  the note that prompted this says "Black - Catalan" — and read from the wrong end it is a
  different idea. Lines written before the field existed read as White.
- **A pattern is filed under one of four kinds**, tactics / strategy / opening /
  endgame, each with its own colour. The list is short on purpose: a pattern you cannot
  file under one of them is usually two patterns.
- **The PGN is kept exactly as pasted, beside the parsed moves.** Re-pointing a line later
  means reading the game again, and a typo mid-edit must not throw away what you pasted —
  so a PGN that fails to parse keeps the text, shows the error, and leaves the board on the
  last moves that did parse.
- **Patterns are read from the server, like plans.** Two reasons, both the plans
  argument: there are a handful of them rather than a thousand, so a fresh read costs
  almost nothing, and they are written on one device and read on another. It bit in
  practice — a browser whose cache held one of four patterns showed one pattern, and
  the copy it showed predated its own comments. `readDocs` trusts any cache that is
  not empty, so a partial one is indistinguishable from a complete one.

- **A study is its own document, because what you know is not about a move order.** It
  was a field on the saved opening line — `study` on `OpeningLine`, the prose written
  where the line was — and the first real use broke it the way the pattern essentials
  broke: the Panov reaches an isolated queen's pawn and so does the Queen's Gambit, so
  the half of the write-up that is *about the isolani* had nowhere to live but inside one
  of those two openings, typed out again in the other, with nothing keeping them in step.
  A pawn structure is not a line, and it is what several lines run into.

  So `studies` is a collection, a study carries a **kind** — opening, structure, endgame,
  theme — and the link to a line is `openingIds` on the study rather than the study being
  on the line. An opening study names the lines it covers; a structure study is pointed
  *at* by the openings that reach it. `/openings/{id}` is the line and nothing else again:
  where it sits, what it plays, its other ways in, the lines under it, and which studies
  cover it.

  **Everything else about it is still read off disk**, which is the one thing that did not
  change and the reason the page could be composed rather than written: the games are the
  dashboard's own slice for the lines it covers (the union, deduplicated by id, so a game
  reaching two of them is one game), the patterns are documents the patterns page holds,
  the model games are documents of their own. A study is a name, a kind, some prose and
  five lists of ids.

  `study` on `OpeningLine` is **left on the documents, inert**, like `ignored` before it.
  `New study` on an opening carries it over into a real study in one press; deleting it on
  the way past would make that move irreversible for the sake of tidiness.

  Studies and openings are both read `{ fresh: true }`. It is the plans lesson: a document
  you write on a phone and open on a laptop must not come from the laptop's cache. The
  dashboard's hot path keeps the cache-first default.

- **A game is replayed once per tab, and a study without openings never reads games.**
  Every page that counts games built `positionKeyMap` — chess.js playing each game up to
  sixty moves — on every visit, and over 1,794 games that measured **6.4 seconds** with the
  screen frozen. Moving between studies paid it each time. `positionKeyMap` now keeps each
  game's replay in a module map for the life of the tab, keyed by id and checked against
  the moves, so a game whose moves were corrected is replayed again: the second build took
  5 ms. And a study reads the games at all only once it covers an opening, which is the
  only thing that counts them — an endgame study opens without touching the collection.

  **And a game is only replayed when something asks for its positions.** `positionKeyMap`
  returns a lookup rather than a filled map, and `scopeGames` does not ask at *All games*,
  so Learn and Mistakes open without replaying anything. Picking an opening pays for
  the games the other filters left, once per tab.

  **The replay itself does not use chess.js.** chess.js generates every legal move to read
  one move of notation, which was 5 to 9 seconds over the collection and the whole of the
  wait on the dashboard and Openings. `fastPositionKeys` in `lib/fast-replay.ts` relies on
  a stored game already being legal, so it only has to find *which* piece moved, and the
  same work takes about 0.2 seconds. Anything it cannot read for certain returns null and
  `chessPositionKeys` answers instead. It agreed with chess.js on all 120,609 positions of
  1,794 games and 92,638 of random ones; a test keeps the two against each other. It is for
  position keys only — a board, a pasted PGN and anything a person typed still go through
  chess.js, which is what checks legality.

- **The studies pages answer from the device and then from the server.** Reading fresh
  was right about correctness and cost a round trip per collection on every page: half a
  second back to the list and a second into a study, for documents that had almost never
  changed. `readLive` keeps the correctness and drops the wait. A caller passing `onFresh`
  gets the device's copy at once, the server is read behind it, and `onFresh` fires only
  when the two differ — measured on the dev server, 503 ms → 211 ms back to the list and
  996 ms → 77 ms into a study.

  **There is nothing to invalidate**, which is why it is not an in-memory cache. Firestore
  applies a write to the device's copy before the server acknowledges it, so your own
  saves are already there; the only thing it can be behind on is another device, and that
  is exactly what the second read catches. A partial cache — the reason these were made
  fresh in the first place — is corrected by the same read rather than believed.

  **An empty copy is an answer, except for the studies themselves.** No model games yet
  is the usual meaning of an empty collection, and waiting on the server for it would put
  the round trip back on every account that has none. An empty list of studies on a study
  page would mean *this study does not exist* for as long as the server took, so that one
  read still waits.

  A caller passing no `onFresh` gets what it always got. The templates page is left
  that way on purpose: it edits against a baseline, and a baseline that changed under you
  half way through an edit is the wrong kind of fresh. `/tags` reads device-first like the
  rest, because reading every list fresh was seconds a tab: the server's copy replaces the
  device's only while nothing has been edited, the counts fill in when what is tagged
  arrives, and a removal still reads that fresh before it cascades.

- **A study is the sections you gave it, and a section is a document.** The study page
  was ten panels in one order on every study, which is the right answer exactly once —
  for the study it was designed against. An endgame study carried an empty Openings
  panel, a repertoire study had nowhere to put the thing it actually wanted to say, and
  improving any of it meant changing the page for all of them at once.

  So `studySections` is a collection: a section's **title, prompt and options are a
  document**, read at the point of display and stored nowhere else, so rewording one
  rewords it on every study already carrying it with nothing rewritten — the tag
  vocabulary's bargain, for the same reason. A study holds `sections`, each naming a
  template and carrying **its own content**. That is what makes two prose sections
  possible, which is the thing the fixed page could not do however many fields it grew.

  **What a section is made of stays in code**, and `SECTION_KINDS` is short because each
  entry is a different editor and a different thing to read: a list of lines, a
  paragraph, boards, openings, your games there, patterns, studies, model games, links.
  A section you cannot file under one of them is usually two sections. Everything above
  that — how many there are, what they are called, what they ask for, what order they
  come in — is yours.

  The content shapes are the ones the app already had: a `StudyIdea` for a line, a
  `PatternLine` for a board, a `StudyRef` for another study, a `ModelGameRef` for a cited
  game. So the boards, the branches, the per-move commentary, the link pickers and the
  embeds all arrived working — the fourth time `PatternLine` has paid for itself.

  **`prose` is one kind rather than three.** The difference between an overview and the
  plans was never the editor: it is two columns and a pair of headings, so `sides` and
  `ranks` are the section's own options and the study that wants both gets two sections.
  Same for links, where `embed` is the whole of what separated Line studies from
  References — a reference is something you go away and read, which an iframe would only
  take over the page to show you.

  **A `results` section points at the study rather than holding a list.** There is one
  answer to which saved lines a study is about — the union of its openings sections,
  deduplicated — and asking for it twice is how two panels come to disagree. The slice is
  computed once by the page for the same reason, since it is a replay of a thousand
  documents.

  **A kind cannot be changed on a section in use, and a template in use cannot be
  deleted.** Both are the same fact: the kind decides which content field is stored, and
  the content is not convertible, so a rename that changed it would drop every study's
  prose quietly. A different kind is a different section. The ✕ beside a template says how
  many studies still carry it, counted off a fresh read — the tag maintainer's rule, for
  what is at stake.

  A section whose template has been deleted anyway is **kept and drawn as such**, with a
  control to take it off: what is in it is prose somebody wrote, and a definition deleted
  elsewhere must not take it with it.

- **`kind` and `color` became tags, and the tags are a list you keep.** Four values and
  three, chosen before anything had been written: a study is an opening *and* a structure
  often enough that picking one was picking wrong, and the fifth thing you want to say had
  nowhere to go.

  The first answer was free text with the vocabulary read **off the studies themselves**,
  the rule `timeControlsIn` follows: there was no list to add a tag to, so writing one on
  a study was the whole of adding it. That is the review form's free-text lesson answered
  halfway — canonicalising the string fixes the *spelling* and not the *choice*, and
  `isolani` and `isolated pawn` typed a month apart are still two rows of the finder
  describing one thing, with neither count true about either. A tag is what the finder
  narrows by, and a list you extend by typing is a list that drifts.

  So `lib/study-tags.ts` is the vocabulary and `/studies/tags` is where it is kept, the
  bargain the review tags and the section templates already make. A tag is an **id that
  cannot change and a name that can**, so renaming one renames it on every study already
  carrying it with nothing rewritten; removing one is the mirror image and genuinely
  destructive, so the ✕ says how many studies it would strip it from and nothing is
  written — not the vocabulary, not one study — until Save.

  **There is no seed.** The review vocabulary ships with one because the ways a move goes
  wrong are much the same for everybody; what your studies are about is not. What there is
  instead is **adoption**: a word on a study that the list does not offer is listed with
  its count and taken into the vocabulary in one press, **keeping the word as its id** —
  the seeded-tag trick one collection along, so every study already carrying it points at
  the new entry with nothing migrated and the `?tag=` links stay readable.

  An unfiled word is still **drawn** wherever it is carried — the study's own picker and
  the finder's Tags row — because those studies are real and a filter that cannot name
  them lies about the list. The finder offers only tags something carries, since a word on
  no study is a dead chip; the study form offers the whole vocabulary, since that is where
  a word is first used. It narrows by **all** of them rather than any, because two tags is
  how a list gets shorter.

  **The order a study's tags are drawn in is the vocabulary's**, read at display by
  `orderedStudyTags` the way the name is. A study stores them in the order they were
  picked, which means nothing; rearranging the list in the maintainer rearranges every
  study at once, with nothing rewritten.

  **A tag can carry a colour**, picked in the maintainer from `STUDY_TAG_COLORS` — twelve
  hues that each read as themselves, because the point is telling tags apart at a glance
  and a free picker hands you two blues nobody can. It is the one place a hue means what
  you say it means: everywhere else a colour has one fixed meaning, and a tag is your own
  word on a list of studies, beside nothing it could be confused with. Grey is the default
  and is stored as nothing, and the pill classes are spelled out whole in `STUDY_TAG_PILL`,
  since Tailwind never generates a class assembled from a variable. The finder's chips stay
  plain `Chip`s: a chip's job is to say whether it is pressed.

  `kind` and `color` are **left on the document, inert**, like `ignored` and `study` on an
  opening before them: the legacy studies are still filed under them and still drawn by
  them.

- **The right button draws on every board, and a line keeps what was drawn.** A press
  circles a square, a drag is an arrow, and the colours are lichess's keys. A drawing is
  part of the position, so it sits on the node of the tree (`shapes`, and on the tree itself
  for the starting position) and is written into the PGN as `[%csl Ge5][%cal Gd4e5]`, which is
  lichess's own form: no new field is stored, and a pasted lichess chapter brings its own.

  `MoveTreeBoard` saves them where the line can be edited, or through `onShapes`. On any other board they are
  scratch, kept in the board and gone with the next left click or the next position.

  The reader used to strip every `[ ]` before it looked at anything, which took the drawings
  and any bracket you typed in a comment. Headers are now skipped where they stand, and
  `readComment` splits a comment into what it draws and what it says. Two comments on one
  move are joined, since that is how lichess writes words and arrows.

- **A section is named on the study as well as on its template.** Two boards sections both
  read *Boards*, with the concept in small type under it. `title` on the section wins over
  the template's, which is still what an unnamed one follows when you rename it. A named
  section folds by itself; the rest share their fold by template, as before.

- **A boards section has one explanation over all its examples**, in the `note` a paragraph
  already used, beside the note each board has. So a concept is a section: its name, what it
  is, and as many boards as it takes.

- **Prose without sides or ranks is one text, not a list of boxes.** An overview with
  chapters and topics under them was a box per chapter with dashes typed inside it.
  `lib/outline.ts` reads `# ` as a heading, `- ` as a bullet and two spaces as a level down;
  Enter carries a list on and Tab moves a bullet in, or leaves the box where there is nowhere
  to go. The edits are typed through `execCommand`, which is what keeps undo working. Old
  boxes are read as bullets by `proseText` and become the text the first time it is edited.
  A section split by side or rank keeps its boxes, since a line there is filed in a column.

- **Related studies was called Leads into**, and asked which line gets there, which is a
  question about an opening put to a study of pawn endings. A section's words are stored on
  the account, so `normalizeSectionTemplate` reads the app's own old words as the new ones
  and leaves anything you reworded alone.

- **A kind of section you have never set up is offered where sections are added.** A new kind
  (exercise sheets was the first) would otherwise reach only new accounts, through the
  starter set. Pressing it sets the section up and adds it.

- **The fixed studies are a tab, not a migration.** `format` says which page a study
  opens on, absent meaning `fixed` — which is every study written before sections existed.
  Those keep the page they were written for, because their prose, boards, citations and
  links already sit in its panels and a conversion would be guessing which section each
  belongs in. The tab only appears once there is something in it, so a new account never
  sees it.

  The two bodies **share one read of the collection**: both need all of it — the composer
  for the studies a section links to and the tags it offers, the fixed page for the other
  end of `related` — so the route reads it and hands it down rather than each billing for
  it on every study you open.

  **New study from an opening is the one place the two meet.** A write-up carried over
  from the saved line was written against the fixed panels and lives in `body`, which the
  composed page has no section for — so a study receiving one is `fixed`, and an opening
  with nothing written starts composed, which is every one of them from now on.

- **`lib/study.ts` is the body and `lib/studies.ts` is the document.** The sections, the
  ideas, the links, `studyBody`, `normalizeStudy` — all of that was written for the
  opening write-up and is unchanged, because an `OpeningStudy` was always just the prose.
  So the new document holds one as its `body` field, and `StudyIdeaList`, `StudyIdeaRow`
  and `StudyLinks` arrived working, embeds and all.

- **A link between studies is stored once, at the end that has something to say.**
  `related` lives on the study that runs *in*, because the sentence belongs there: "after
  5…e6 6.Nf3 Be7 7.cxd5" is a fact about the Panov's move order, not about the isolani.
  The other end is `studiesLeadingTo`, derived by reading the handful of studies there
  are — so the structure study lists every opening that arrives at it, each carrying the
  note that opening wrote, and not one of those sentences is stored twice. A study
  claiming to run into itself is dropped on read, since the row would link to the page
  you are standing on.

- **A study's patterns are stored on the study; an opening's were stored on the pattern.**
  The two are opposite and both are right. `openingIds` has always been a field on a
  pattern, so the opening write-up's control was the pattern form's own reached from the
  other end — which is why it saved at once rather than with the study. A pattern has no
  field naming a study, so a study holds `patternIds` and it saves with everything else on
  the page. The rule is the same either way: one answer in one place.

- **A model game is drilled from the move it is marked to start on.** A game is kept
  because of what it shows, and the way you find out whether you actually have it is to be
  put back in the position and asked what was played. `startPly` is where its author
  pointed the board and therefore the position the game is kept *for*, so that is where
  the drill deals from — opening at move one would spend the first fifteen questions on an
  opening you already play.

  **A wrong guess does not end the run**, and that is the one place this differs from the
  pattern drill's line card. That one stops at the first miss, which is right for a
  four-move idea you either know or do not. A model game is forty moves, and stopping at
  the first would measure the first gap and leave everything after it unmeasured for ever.
  So the move is shown, it goes down as a miss, and the game carries on — which is what
  makes the record worth having: it says *where* a game stops being remembered, not
  whether you got to the end of it.

  **A right answer with nothing written on it simply moves on.** The pause exists to show
  you something, and pausing on every move of a forty-move game to say "right" is forty
  presses for nothing. A miss always pauses, and so does a move carrying a comment,
  because the commentary is the reason the game is kept and the moment it is worth reading
  is the one right after you have been asked for that move.

  **The record is per ply, in `drills` on the game**, keyed by the move's own ply — the
  shape `drills` already takes on a game and on a guide, where a `merge` write on a map
  field merges keys, so one answered move never clears the rest and a run you abandon half
  way still counts for the moves you did answer. `saveModelDrill` writes the one key,
  deliberately not `updateModelGame`, which takes a whole body: the editor has no copy of
  `drills`, so `modelGameBody` leaves it out and `normalizeModelGame` reads it. That
  `updateModelGame` was a plain `setDoc` is a bug this found rather than introduced — it
  would have erased every record the next time anything on the game was saved, which is
  exactly what `updateGuide` was once doing to a sheet's drills. It is a merge write now.

  **Everything the page reports is derived from those records.** `runs` is the number of
  attempts at the **first move you are asked for**, because reaching that move is what
  starting a run means — a figure that costs nothing and cannot disagree with the records
  it is read from, where a stored counter could. `found` is over every attempt at every
  move, so it is your record on this game rather than your score last Tuesday, and
  `lastFound` is the figure you want right after a run. `weakMoves` ranks only the moves
  that have actually been asked, since a move nobody has put to you is not a gap, and a
  move missed **last time** leads the ones merely missed sometimes — the drill's own rule,
  because six right and one wrong reads the same whichever order they came in.

  **There is no `due`, and that is deliberate**: the unit being scheduled is the game, not
  the move. You sit down and play a game through; you do not meet its 23rd move on its own.
  So the record is the measurement and nothing else, and what to drill next is read off it
  rather than written into it — the rule the whole analysis layer follows.

  **The board is derived from how far you have got**, so a wrong move never has to be
  unwound: the next render draws what has been shown, or the whole game once the run is
  over. The run itself is state **matched by key** — the game, the round and
  `drill.start` — rather than reset in an effect, which would be a synchronous `setState`
  in one: the drill is not known until the game has been read, so there is no initial
  value to compute at mount. A state whose key is not the current run's is never read, so
  nothing of the last run's can survive into the next, and re-pasting the PGN starts a
  fresh run rather than leaving the board half way through a game whose moves have changed.

  `MoveTreeBoard` draws it with `edits={false}`, for the reason the pattern drill needed
  that switch: *remove this move* would offer to delete the thing being asked for.

- **Model games are their own collection, and that is the whole decision.** They are not
  `GameRecord`s with `source: 'upload'`, because an uploaded game is **yours** — `any`
  means any, so it counts in every slice, every split and every rating pool — and a
  hundred of Karpov's games inside the figure that answers how you are doing would quietly
  be answering a different question.

  The game itself is a `PatternLine`, which is already exactly what it is: a PGN kept
  whole, the moves parsed off it, where the board opens, which way round to read it and a
  comment on any move. So the board, the variations, the PGN round trip, the commentary
  list and `useLineEditor` all arrived working — the same reuse an exercise's solution
  makes. `line.title` and `line.note` are left unused, because the players name the game
  and `description` says what it was about, and two answers to one question is what this
  codebase keeps finding.

  The players, the event, the year and the result are **read off the PGN's headers**
  (`pgnHeaders`, exported from `lib/upload.ts` rather than copied), since a game pasted
  from a database carries all four and asking for them is asking for what the paste
  already said. Re-pasting fills only the fields nothing has been typed into: a
  correction made by hand must not be undone by the paste it was correcting.

- **A citation carries the ply, and that is the point of it rather than a convenience.**
  A model game is cited for the structure it reaches, so the board opens on move 11 where
  the pawn is taken and the isolani appears — not on move one, and not necessarily where
  the game's own `startPly` points, which is the game's answer rather than this study's.
  `useLineEditor` therefore takes an `openPly`, read once in a lazy initialiser: an effect
  would draw the home position for a frame and then jump, and setting state in one is what
  the purity rule forbids. An empty ply box means "wherever the game itself opens", which
  is not the same thing as ply 0 — so `withGameRef` takes a patch, where `undefined` is
  expressible.

- **One picker for every link on the page, and the rows are each panel's own.** Linking a
  pattern, a study, a model game and a saved line are the same act — find the one you mean
  in a list of sixty, press it, carry on — so `LinkPicker` is one control, folded until
  asked for, with a search box because a list that long is searched rather than scrolled.
  What differs is the rows *already* linked, which each panel draws itself: a pattern row
  says how far it has been taken apart, a model game row says which move it opens on, and
  a study row carries the sentence about how you get there.

- **A study has boards, and a board is a line.** The prose was the whole of it, and
  reading it was the problem the pattern write-up had already solved one level down: "White
  pushes the isolani to d5 at the right moment" is a claim about a position, and until that
  position is in front of you it is a sentence you nod at.

  `examples` on a study is a `PatternLine[]`, which is the fourth thing in this app to be
  exactly that — a pattern's examples, an exercise's solution, a model game, and now this.
  A PGN kept whole *or* a FEN with the moves played on top of it, branching where it
  depends on the reply, with a comment on any move. So an opening study's main line and an
  endgame study's bare position are one field rather than two, and nothing had to be built:
  the board, the variations, the PGN round trip, the per-move commentary and the two paste
  boxes all arrived working.

  **One list, and nothing in it is the main line** — the rule a pattern's examples already
  follow, and it matters more here: an endgame study has no main line at all, and a
  structure study is several positions showing the same thing. The first is first only
  because it was added first.

  The panel sits **directly under the overview and above the plans**, because that is the
  order it is read in: what this is, the position it is about, then what to do in it.

- **`LineEditor` and `LineBoards` are the one editor and the one reader.** Writing a line
  up on a board was `LineFields` inside `PatternForm`, and reading one was `ExampleBoard`
  inside `PatternStudy` — both private, both about 150 lines, and the study needed both.
  Copying either would be copying the parts that are easy to get wrong: the cursor held as
  moves rather than node ids, the FEN and the PGN each kept when they will not parse, the
  two complaints that must not be one, `open here` refusing a cursor inside a variation.

  So they are components, and the two screens that had them were **moved onto them** rather
  than left alone — the same thing `useLineEditor` did when the exercise sheet needed the
  cursor. `LineBoards` owns which example is showing, which is why `PatternStudy` lost that
  piece of state: chips over one board is the reader's own rule, not the page's.

  `split` is the one thing that differs between the two uses, and it is a layout question
  rather than a behavioural one: the commentary goes beside the board in a panel with the
  width of a page, and under it in the 26rem column the pattern write-up pins. A split
  inside 26rem squeezes the board back to the size it was before it was made bigger.

- **`onMainLine` moved to `lib/movetree.ts`, and it is not `!isVariation`.** That one asks
  only about the last move, so a path can end on the first of its siblings having turned
  off the main line three moves earlier. `startPly` counts along the main line, so what a
  line editor has to ask is about the whole path.

- **`normalizeLine` re-reads the moves from the PGN**, because the two are copies of one
  thing and the PGN is the authority — the rule the exercise sheet already followed, now in
  the domain module where the study's read could reach it. A PGN that will not play from
  the stored position leaves the moves empty rather than throwing, since this runs on the
  way out of Firestore. An unreadable `startFen` is **kept** rather than replaced with the
  opening position: `lineTree` already falls back to move one, and swapping in a different
  position would quietly change what the line is about.

- **The panels of a study come from a table**, `STUDY_PANELS` in `lib/studies.ts`, for the
  reason `TRANSITIONS` and `GAME_NAMES` do. Each row carries the `hint` that renders as
  its own empty state, so an unwritten panel says what belongs in it rather than reading
  as a gap. Adding one is a row plus a panel; the list is deliberately short, because what
  makes a study standard is the *shape of an idea* — a side, a rank, the pattern it
  belongs to, the games showing it — rather than eight boxes left empty.

  The order reads as three groups: what you know (overview, plans, patterns), what it
  connects to (studies, model games, openings and what your own games did there), and
  where it is written up elsewhere (lines, references). The order *is* the page.

  `studyPanelId` prefixes the fold key, because `useFolded` keeps one record for the whole
  app and `games`, `patterns` and `results` already belong to other pages — an unprefixed
  key folds two unrelated panels together. It is deliberately not keyed by study: folding
  Model games away says you do not want that panel, not that you do not want it here.

- **What the opening has been worth is its own section, above the breakdown.** The three
  splits sat inside **Your games here**, under the list they are a summary of and below
  the variants table that breaks the same figure down — so the parent's number was read
  after its children's, and only by opening a panel that is folded by default.

  **Results** carries it instead, and its `meta` is the whole point: a panel's meta stays
  visible while it is folded, so the line the study folds down to is `12 games · 54%` and
  the green/grey/red bar. It is **the variants' own bar**, the same four spans, because a
  parent and its children drawn on two different scales is the one thing this panel must
  not do — the row below says 2 games · 50% with a bar, and now the heading above says the
  same about the whole line.

  Your games here is then what its name says: the list, nothing else. Its meta drops the
  score and keeps the count, since the score is upstairs and printing it twice invites the
  question of whether the two are the same figure.

- **Patterns are a section, and the link has one home.** They were pills in the **Plans**
  panel's `meta`, which made the ideas you have actually written up a footnote to the ones
  you have only described — and gave them nowhere to be edited from, so the only way to
  name an opening on a pattern was to open the pattern.

  Now a section under Plans, with a row each: the kind as a badge and `describedBy` in the
  finder's own words via `DESCRIPTION_LABEL`, so a row here and a chip there say the same
  thing. Every row opens the document the patterns page holds, which is the whole reason
  this links rather than describing — the board, the boundaries and the drill are already
  there.

  **An *opening* stores no list of patterns.** The link has always been `openingIds` on
  the pattern, so the opening write-up's control was the pattern form's own reached from
  the other end; a field there would have been two answers to one question.
  `setPatternOpenings` writes that one field — deliberately not `updatePattern`, which
  takes a whole body and clears every optional field the body did not set, so handing it a
  copy read when the page loaded would quietly drop whatever had been written to that
  pattern since. It therefore saved at once, which was the one control on that page not
  waiting for Save.

  This panel now lives on a study instead, where the link is `patternIds` on the study and
  saves with everything else — a pattern has no field naming a study, so there is nothing
  at the other end to read. `setPatternOpenings` stays as the only single-field writer for
  the opening link, which is what the pattern form wants if it ever needs one.

- **References are cards; line studies are boards.** They are two sections rather than one
  because they are reached for at different moments. A reference is a video or an article:
  something you go away and read, which an iframe would only take over the page to show
  you. A line study is the moves themselves, and the whole point of naming it here is to
  play a variation without leaving the page you are writing on — so it is embedded, which
  is what lichess documents under *Embed a chess analysis in your site*.

  The embed is per **chapter**: `/study/embed/{study}/{chapter}`. A URL naming only the
  study has no chapter to show and that route answers 404, checked against the real site,
  so it falls back to a card rather than framing an error — and the section's hint says so,
  since that is the thing deciding what you get. In practice lichess puts the chapter in
  the address bar as soon as you open one.

  `lichessEmbed` **builds** the URL from parts it has checked — the host must be lichess
  over https, both ids must be the plain alphanumeric ones lichess mints — rather than
  rewriting the pasted string and handing it to an iframe. A query or fragment on the way
  in does not survive. `bg=dark` rather than the documented `auto`, because this app is
  dark whatever the device is set to and an embed reading the system theme would come up
  white inside a black page.

- **One `links` array holds both sections, and a link says which it is in.** The same shape
  as `StudyIdea.section`, so a third links section is a row in the table rather than a
  migration. A link carrying no section is **defaulted to `references`, not dropped** —
  which is the opposite of what an unknown *idea* section does, and deliberately: an idea
  has always carried one, so a bad value there is a hand-edited document naming a category
  the screen cannot draw, while a link carrying none is every link written before the
  second section existed. Throwing those away would be deleting references to make room
  for a field. `studyBody` applies the same fallback, because the writer must not be able
  to emit `section: undefined` — an undefined value rejects the whole document.

  The panel is handed the study's *whole* list and told which section is its own, rather
  than a ready-made subset. What `onChange` hands back becomes the new value of the field,
  so a panel editing a subset would drop the other section's links on every edit.

- **Thematic patterns live in `thematicPatterns`**, not `patterns`: the saved opening lines
  hold that collection id and are not moving for a cosmetic reason. See the note in
  `lib/firestore.ts`.
- **The tag vocabulary is fixed when you use it, and you are the one who fixes it.** It lives in
  `lib/tags.ts` and on your own user document, seeded with `DEFAULT_TAG_GROUPS` — grouped by what
  actually broke: tactics missed, tactics allowed, calculation, strategy, endgame, opening,
  mindset — and edited on the Tags page. A count is only comparable across
  months if the words stay the same, which is what a fixed list bought and what the review form's
  free-text box quietly took back: anything typed into it became a tag, so `fork` and
  `italian fork` were two rows of the Mistake database describing one mistake and neither total
  was true about either. Adding a tag is a deliberate act now, which is the difference between a
  vocabulary and a pile of words. The groups carried a one-line gloss each; the names say it.

- **A tag is an id that cannot change and a name that can, and the split is what makes the list
  editable at all.** Reviews store the **id**, so renaming a tag renames it on every entry already
  carrying it with nothing rewritten, no migration and no backfill — the name is read at the point
  of display and nowhere else. Removing one is the mirror image and genuinely destructive:
  `removeTagEverywhere` strips it from every review that carries it, because a word struck off the
  list but still being counted would be worse than leaving it there. So the ✕ beside each tag says
  how many entries it would take the tag off, and nothing is written — not the vocabulary, not one
  review — until Save.

  **Each seeded tag's id is the word itself**, and that is load-bearing rather than lazy. Every
  review ever written stored exactly those strings, so the vocabulary arrives with every existing
  entry already pointing at the right tag: zero migration, and `?tag=` links stay readable. A tag
  you add later gets a minted id, because an id spelled out of the name would change with the name
  and orphan everything carrying the old one.

  Moving a tag between groups is free and had to be possible: the group is derived at read time and
  never stored on a review, so without a move control the only way to re-file a tag would be to
  delete it — which would take the entries with it. That is a trap, not a feature.

  This is the opposite bargain to a pattern's name, which *is* its tag and so leaves the old string
  behind when renamed. The difference is that a pattern is a document you wrote and a tag is a word
  in a list, and a word in a list is exactly the kind of thing you fix the spelling of.

- **An exercise guide is a sheet of positions, and an exercise is a line played from
  one.** The positions come from somewhere else — a PDF, a book, a photograph of a
  handout — so one starts as a FEN you paste in. **Lichess has no endpoint that turns a
  picture of a board into a FEN**, which was worth checking because it would have removed
  the typing: its own forum only covers going the other way, and the service that does
  scan diagrams sells a browser extension and a phone app rather than an API. So there is
  nothing to call, and the position is a box you fill.

  Everything below the position is the app's own machinery reused. An exercise's solution
  is a `PatternLine`, because that is already exactly what it is: a position with moves on
  top of it, branching where the answer depends on the reply, and a comment on any move.
  The board, the PGN round trip, the variations and the comments all arrived working —
  and it is the other half of what `startFen` was added for, a position with no game
  behind it.

  The board is the way in and the **Moves** box is the other one, because a solution often
  arrives as a line you want to paste and dragging six moves to write one down is slower
  than typing them. A bad FEN and a bad line are **two complaints, not one**: a single slot
  put "check the move notation" under the position field, which sends you to the box you
  did not touch.

- **A comment keeps the space you just typed, and trimming it was a typing bug.** The PGN
  tokenizer trimmed what it read out of `{ }`, which looks like tidying a pasted game and
  is not, because the line editors write every keystroke back out as a PGN and read it
  straight back. A comment ending in the space you had just pressed came back without it,
  so the next word landed flush against the last: "wins the piece" could only ever be
  typed as "winsthepiece". It was true in the exercise card and the pattern form alike,
  for as long as both have existed.

  The comment is now stored exactly as written. A comment that is *nothing but*
  whitespace is still no comment, because `commentAt` refuses one and `fromPgn` goes
  through it — so `{   }` in a pasted game still arrives as nothing. What is left is
  padding on a real comment, and that is the **display's** to tidy: `commentedNodes` and
  the move list trim where they draw. Storage keeps what you typed; the screen decides
  what to show. The check that matters types a whole sentence one character at a time
  through the editor's own write-and-read, which is the only way this shows up at all.

- **A branch is a shape, not an indent.** The tree put each variation behind a one-pixel
  rule at the same colour however deep it went, and a long variation wraps — so the
  second line of one branch read as the next branch down, which is precisely the point at
  which a sheet of five lines stops being readable. A block with a tint behind it has
  edges you can see wherever it runs.

  The rule and the tint fade with depth rather than changing hue. Every colour here
  already means something — red a blunder, amber a mistake, violet the engine, sky a
  selection — and a rainbow of nesting levels would be four more things to decode on a
  panel you are reading moves off. Past the third level they stop fading: the indent
  still grows, and a rule you cannot see is worse than one that repeats. The main line is
  a step brighter than the branches, because it is read where they are scanned.

- **An exercise saves on its own, and that needs a baseline.** A sheet is filled in over
  days and one position at a time, so being made to commit all twelve to keep the one you
  have just finished is the wrong unit: you either save work you were still in the middle
  of, or leave the finished one at the mercy of the device.

  A guide is one Firestore document and an exercise is an entry in its array, so the whole
  document still goes over the wire — what makes this a *partial* save is what is in it.
  `savedGuide` holds the server's own copy, and saving one exercise writes that with the
  one entry replaced, so every other edit on the device stays a draft. The order is the
  sheet's rather than the exercise's, so it is taken from the baseline and left alone;
  reordering is a change to the sheet and belongs to **Save guide**. An exercise the
  server has never seen is the one case with no place to go back to, and it is inserted
  where it sits in the working copy.

  `dirty` became **derived** in the same move, and had to. A flag can only say that
  something was touched — typing a word and deleting it again left the sheet claiming
  unsaved changes with nothing to save — and once one exercise can be saved by itself,
  "is there anything left" is a question only a comparison can answer. The folded header
  carries a dot rather than a word, because on a sheet of twelve this is something you
  scan for and "unsaved" twelve times over is a column of noise.

- **`useLineEditor` holds the cursor, and the second screen is why it exists.** Editing a
  line on a board is the pattern form's job and now the exercise card's, and the part that
  is easy to get wrong is subtle enough that two copies would be two copies to get wrong:
  the cursor is held as the *moves* leading to it, never as the ids of the nodes along the
  way, because every edit round-trips the line through its PGN and `fromPgn` mints fresh
  ids each time. The pattern form was moved onto it rather than left alone, so there is
  one of them; `patternline-checks` already covers the behaviour and passed unchanged.

- **A guide saves by a button and keeps what is unsaved on the device**, the plans model,
  because it is the same job: a sheet is filled in over days, on whichever device is to
  hand, and a page that wrote every keystroke to Firestore would lose edits to an
  out-of-order write or a suspended tab. `draft.ts` gained a third kind rather than a
  second copy. A draft outranks the server only until the server moves past it — the same
  `updatedAt` comparison a plan makes.

  Exercises you added and never filled are **dropped on save**, which is why a fresh one
  carries no title: the card shows `Exercise 3` as its placeholder and falls back to it
  when drawing, so writing the number in would be text you did not type, and text you did
  not type must not be what keeps an empty card alive. `exerciseHasContent` is also
  deliberately not `lineHasContent`, which counts any `startFen` at all — and every
  exercise has one, so it answered yes to a card nobody had touched.

  **An exercise can be moved up or down the sheet**, because the order is the sheet's and
  an import that lands one out of place should not mean typing the rest again. The
  controls sit on the folded header rather than inside the open card: reordering is
  something you do to the list, where the run of them is visible at once. `moveExercise`
  finds the exercise **by id, never by the index the render captured** — several presses
  land in one React batch and each would otherwise swap against the list as it was drawn
  rather than as it is, which is how three quick taps become one. A move off either end
  returns the list unchanged, so no caller has to range-check first. The buttons stay in
  the layout when they cannot be used, or the row would shift under the cursor as you walk
  something down the list.

  **A sheet is starred, not a position on it.** The star says which positions to drill
  now, and the unit that decision is actually made in is the sheet: this handout and not
  that chapter, one ticked and one not. Starring positions one at a time would be a
  second answer to a question the sheet already answers — and the sheet is the thing you
  work through, so it is also the thing you choose between. So `starred` is a field on the
  **guide**, pressed on the list where the sheets are side by side, and `/learn` grows
  `from my starred sheets` beside `from my solved exercises` rather than a second control
  shape: the ways to drill are chips, and this is one of them.

  `sheetsToDrill` is the whole rule, and it narrows **nothing else**. An unstarred sheet
  is not excluded from `from my solved exercises`, because the star says what you want
  *now* rather than what is worth drilling, and turning one off must never take a position
  out of the full set.

  `setGuideStarred` writes the one field with a `merge`, deliberately not `updateGuide` —
  which takes a whole body, so handing it a copy read when the list loaded would write
  that copy back and drop whatever the sheet's own editor had saved since. The same reason
  `setPatternOpenings` exists. Unstarring **deletes** the field rather than writing false,
  so an unstarred sheet carries nothing, which is also the shape `guideBody` writes.

  **`updateGuide` had to become a merge write, and that was a real bug of its own.**
  `drills` is a map the drill writes a key at a time and the editor has no copy of, so a
  plain `setDoc` erased every record on a sheet the next time anything on it was saved.
  Merging costs nothing here: `guideBody` writes all of its own fields every time, and an
  array field is replaced wholesale rather than merged, so removing an exercise still
  removes it.

  **Solved is what you said, not what the app worked out.** Nothing here checks an answer:
  a position you solved in your head and wrote one line for is as done as one annotated to
  the last move. The figure beside it is the honest middle — `started`, something written
  and not yet called finished — which is the pile worth coming back to.

- **The drill asks where the pattern stops working, because that is the part looking
  cannot teach you.** Showing a write-up's own diagram and asking what the idea is tests
  whether you remember a picture, and you are right every time within a week. Recognising
  Anastasia's Mate in the position you wrote it up from is not the skill; seeing the f6
  knight and knowing the mate is off is the skill.

  Questions 3a and 3b already record exactly that, and the useful discovery is that
  **every boundary point is a complete card with nothing new written**. A point under 3a
  is a change the pattern fails under; one under 3b is a change it survives — so the
  section a point sits in *is* the answer. That makes the drill marked rather than
  self-graded, and it worked on all eight write-ups the day it landed: 31 cards, none of
  which anyone had to author.

  A `fen` on a point upgrades a card rather than enabling one. With a position you are
  shown the board and have to find the change yourself; without one you are told the
  change in words and asked the same question. The first is the real exercise, the second
  is what the method gives away for free, and the drill needs neither to exist before it
  is useful.

  Questions 1 and 2 make no cards. They describe the pattern itself, which the example
  already shows, and neither states something that can be true or false of a position.

- **A boundary can say why, and that is the half nothing here can mark.** Breaks or
  holds is the question a section answers for free; *why* is the one you actually have
  to know, and there was nowhere to write it down. `why` is an optional field on a
  point, revealed with the answer.

  **Optional, and that is the design rather than a half-built field.** A change the
  pattern works through usually has nothing to justify beyond "nothing it relies on
  moved", so a required box would be filled with that sentence forty times. A boundary
  with no reason is a complete boundary, and the reveal simply shows nothing — a line
  saying none was written would be furniture on half the deck.

  **The question asks for it on every card, written or not.** Wording the prompt from
  whether a reason happens to be stored would tell you something about the answer before
  you had given one. So every card asks "and why?", and some of them have nothing to
  show you afterwards, which is the honest state: you were asked to think and there was
  nothing on disk to check yourself against.

  What the reason answers comes off the sections table as `asks` — `why it breaks`,
  `why it still works` — so the form's placeholder and the drill's heading are the same
  words, and 1 and 2 offer no box at all because they have no `asks`. The reason sits
  **before** the position in the editor, because it is the half every boundary can have:
  a change you can explain in a sentence is worth writing down whether or not you ever
  set the board up. It shows on the write-up too, as the quiet line under the claim,
  since a field you can only see by drilling is a field you will not write.

- **A position handed to you out of its game says whose move it is.** A boundary and a
  coach's exercise are the same problem: a board with no moves in front of it, where the
  side to move is the first thing you need and the only thing the picture cannot tell
  you. The board was already turned to that side; `playLabel` is the part you can read,
  and it is one function rather than a phrase written twice, because two screens wording
  it differently is exactly the kind of drift this codebase keeps finding.

  On the drill it is read off **the board** rather than off the card, so it still tells
  the truth after you have played a move on it.

- **The drill board is playable, and nothing it holds is kept.** Some boundaries are
  worked out by pushing the pieces — the king walks up, the pawn runs, and the answer is
  on the board rather than in your head. `MoveTreeBoard` is read-only without `onTree`
  and the drill passed none, which is also why it sat there saying *No moves yet — play
  one on the board* under a board you could not play on.

  The moves belong to the card and go with it. They are **matched to it by key** rather
  than cleared when it moves on: a board whose key is not the current card's is never
  read, so there is no effect to synchronise and nothing of the last card's can survive
  onto the next one's. `back to the position` throws them away outright, which `⏮` must
  not do — that one moves the cursor, and a step back that deleted what you had played
  would be a different control wearing the same icon.

- **A point has an id that does not change and text that does.** A drill record is keyed
  to the point, so rewording one keeps what you have learned about it instead of quietly
  starting a new card — the same split the tag vocabulary makes, for the same reason.

  **A point written before ids existed is given one derived from its own text**, FNV-1a
  over the trimmed lower-cased string, which is stable across reads and so lets a record
  find its point again with nothing migrated. It becomes permanent the first time the
  write-up is saved. The window where that is not true is a point reworded before the
  write-up has ever been saved again, which loses a card that by definition has never been
  drilled. That is why the editor is a row per point rather than one textarea of lines:
  re-deriving the list from text on every keystroke would mint a new id the moment you
  fixed a typo. Pasting text with newlines in it still splits into a row each, which is
  the bulk entry that cost.

- **The schedule is a ladder you can read, and a miss falls all the way down.** 1, 3, 7,
  16, 35 then 90 days, forward a rung on a right answer. A plain ladder rather than SM-2's
  arithmetic, because the thing being spaced is a handful of boundaries per pattern and a
  schedule you can state in one line is one you can reason about when it puts something in
  front of you too often.

  A miss goes back to tomorrow rather than one rung down: the boundaries are the whole
  point of the method, so getting one wrong means the pattern is not learned in the way
  that matters. The queue is taken once per session and never re-sorts, the rule the game
  drill already follows — the next card must not move while you are looking at this one.

- **A card can be skipped, and a skip writes nothing.** It is not a miss, which would
  drop the card to the bottom of the ladder, and not a pass, which would push it out: it
  is *not this one*, usually about a write-up still being written, and the card stays
  exactly as due as it was. Guessing instead would put a real miss in the record and drag
  it back to tomorrow, which is the opposite of what was wanted.

  It is plain text beside the two answers rather than a third button, because it is not a
  third answer. The session counts them and says so at the end — a drill that went silent
  about them would read as having quietly marked them wrong.

- **The queue deals round the write-ups, and the clump is why skip was asked for.** Every
  unanswered card is due at 0, so the due order left them all tied and the tie-break was
  the key — which begins with the pattern id, so all nine of one write-up's boundaries
  arrived in a block. Taking a pattern apart therefore *punished* you with a run of nine
  cards about one idea, which is both the dullest way to meet them and the worst, since
  the second card tells you what the first was about.

  `dueCards` ranks each card within its own pattern and sorts by `due`, then that rank:
  every pattern's first boundary comes before any pattern's second. It only ever reorders
  cards that fall **due together** — a card genuinely due earlier still leads, because the
  schedule is the point of the ladder. Measured on three write-ups of 5, 4 and 4 cards, the
  queue reads `C A B` four times over and then the one write-up with a fifth.

  `drills` lives on the pattern document keyed by point id, like `verdicts` and `drills`
  on a game: a `merge` write on a map field merges keys, so answering one boundary never
  clears the rest.

- **An opening write-up drills its lines, not its boundaries.** "Does the pattern
  still work here" is the right question for a tactic, where the pattern is a shape you
  either see or miss. An opening pattern is not a shape: it is a **sequence you are
  supposed to know**, so the useful test is the position in front of you and the moves
  it wants back. Asking whether it still works asks nothing about the thing you were
  trying to learn.

  So a `kind: 'opening'` write-up turns each of its examples into a card. The position
  it opens on, the pattern's own name and the saved lines it is filed under — enough to
  remember what this one is for — and then you play it out, with their replies supplied
  from the example you wrote. What is held back is the example's **title and note**,
  which usually say what the line *does*: that is the answer. The two kinds compose
  rather than replacing each other, so boundaries written on an opening pattern still
  make their own cards.

  **`development` is what the kind used to be called**, and the name was a step away
  from the thing: it named the *phase* a pattern belongs to, where every write-up filed
  under it was about one opening — and a drill cannot ask an opening question of a kind
  that does not say it is about openings. Read forward by `readKind` on the way out of
  Firestore and on the way out of the query string, never migrated, the habit every
  stored shape here follows.

  **An example is identified by itself**, since a `PatternLine` has never carried an id
  — it is an entry in an array, identified by where it sits, and a record keyed by
  position would move to a different example the moment one was removed from the middle
  of the list. `lineCardId` is the same FNV-1a a point without an id gets, over the only
  two things that make the line what it is: the position it opens on and the moves
  played from it. Re-pointing or extending a line therefore starts a new card, which is
  the honest answer — a line you have rewritten is not the line you had learned. It is
  filed in the same `drills` map, under a `line:` prefix so the two kinds cannot collide.

  **The board is derived from how far you have got**, rather than kept, so a wrong move
  never has to be unwound: the next render draws the line as it stands, or the whole of
  it once the card is over. Their reply is *played* rather than waited for, because it
  comes from the example and there is nothing to find in it.

  **A board can be playable without being editable**, which `onTree` had been the switch
  for both of. `remove this move` under a drill offers to delete the thing being asked
  for, so `MoveTreeBoard` takes `edits` as well.

- **It is its own page rather than a third source in `/learn`.** The two drills share a
  concept and almost no mechanics — this one is two buttons and no engine, no filters, no
  proposed moves — and threading a foreign card type through `/learn` would have made
  every prop of `DrillCardView` conditional. The way in is from the patterns finder, which
  carries the number due and disappears when there is nothing to drill at all, because a
  control that always says nothing due is one you stop reading.

- **Clicking a boundary on the write-up puts its position on the board.** "Black has an f6
  Knight" is a claim about a board, and until you can see that board it is a sentence you
  nod at. It is the same position the drill will ask about, so reading it and being tested
  on it are one board rather than two descriptions of one. A point with no position stays
  plain text: making every sentence look clickable would promise something three quarters
  of them cannot do.

- **A tag links to what you should study for it, and the link is kept on the tag.** Writing
  *R+P v R* on a mistake says what went wrong and not where you wrote down the answer.
  `studyIds` and `patternIds` sit on the `Tag` itself, so one link reaches every mistake and
  exercise already carrying it, and a study finds its tags by reading the same list
  (`tagsLinkedTo`) rather than storing a second copy.

  `TagLinks` draws them inside `TagPicker`, which is every form with tags, and on the folded
  cards, since a saved entry opens folded. They open in a new tab: the forms hold unsaved
  words and a drill is half way through. `TagPractice` is the other direction, on both study
  pages and the pattern page, with a link to Learn for your mistakes and one for exercises.
  Learn still waits for Apply, its own rule.

  This is not the link on a move (`MoveLinks`), which says *this* mistake is about that
  study. The Tags page uses the same control to set both.

- **The tag list is read from the server on its own page.** It is written whole, so saving
  over a stale copy would lose what another device added. A group with no tags is now kept,
  since you make one before you fill it; the picker leaves it out.

- **The maintainer reads the games fresh when a tag is about to go, and not before.** It is
  the one screen that writes to many games at once: a cache missing a game written on another
  device would leave that one tagged, so "deleted everywhere" would not be everywhere, and the
  count in the warning would be wrong. But fresh is a billed read per game, and it was paid on
  every opening of the page, when adding and renaming touch no game at all. So the page opens
  on this device's copy, the first removal reads them fresh once, and Save waits for it.
- **A fresh read of the games costs what changed in them.** The free plan is 50,000 reads a
  day for everybody, one account here is 1,866 games, and a full read per Refresh was nine
  tenths of everything billed. Every write to a game or a saved opening stamps `changedAt`
  (`patchGame` is the one place a stored game is written), and `readChanged` in
  `lib/changed-reads.ts` asks only for what came after this device's last read.

  Two traps in it. The mark is the last **read**, never the newest stamp in the cache: this
  device's own writes are in there, and starting from one skips what another device wrote
  before it. And a deleted document has no stamp to find, so the count is compared and a
  mismatch reads everything. A new write to either collection has to carry the stamp, the
  scripts' included, or other devices never hear of it.

  `getGame` reads the one game a link names. The small collections are still read whole.

- **The heavy fields of a game are not indexed, and that is a setting on the database.**
  Firestore indexes every field on its own, every move of every analysis included: 12 MB of
  games took 277 MB of the free 1 GB. `analysis`, `verdicts`, `annotatedPgn`,
  `variationsPgn`, `moves`, `clocks`, `review`, `drills` and `practice` are exempt, since
  nothing queries them. A new heavy field on a game wants the same; the command is in the
  README.
- **A tag written before the vocabulary offered it is `UNFILED`, and the maintainer is where it
  gets a home.** Everything hand-written before there was a list lands there, with the number of
  entries carrying it and a group to drop it into — which is how a personal word gets into the
  vocabulary without the app's own seed carrying one user's vocabulary around. The review form
  shows such a tag too, under *Not in your vocabulary*: a tag that vanished from the form while
  staying on the review would read as the form being broken.

  **An unfiled word can also be cleared.** Its count links to the dashboard narrowed to
  `?tag=` that word, to take it off by hand where it was wrong, and **remove** marks it
  to be stripped from every review on Save — the same cascade, the same warning with its
  footprint, and nothing written until Save, as deleting a listed tag does.
- **A search fails in three ways, and they are three tags.** The move was never a candidate
  (`never considered the move`); it was a candidate, got cut, and was good (`abandoned a good
  line`); or the whole think ended before it was finished (`stopped calculating too early`).
  Dropping a line you had already started is not the same as never starting, and neither is the
  same as playing before you were done — one list could only name one of them.
- **Tactics have a direction, and it is two different mistakes.** Missing a fork your opponent
  left you is a failure to look; walking into one is a failure to check what your move allows, and
  the training for each is nothing like the other. A single list of bare motifs — `fork`, `pin` —
  could only ever mean one of them, and it read as the missing kind, so there was no way to record
  hanging a piece. `Tactics allowed` holds the other direction, with each tag saying so on its own
  (`hung a piece`, `allowed a fork`) since a tag appears alone in the mistake table. The existing
  tags were not renamed: only the group was, from `Tactics` to `Tactics missed`, and group names
  are derived at read time while tag strings are stored — so nothing already written was
  orphaned — and still is not, now that the whole list is editable, because the group a tag is in
  is derived from the vocabulary rather than stored beside it.
- **Reviews live on the game document**, like the analysis, not in a subcollection. The dashboard
  already holds every game, so filtering by review state, counting tags and finding the next game
  to review cost no extra reads. `saveGames` merges, so a re-sync never clears a review.
- **Entries fold.** Three moves of questions, lines and tags is a long form, so each entry has a
  `+`/`−` and collapses to its move, its evaluation and either its tags or "Hard to find". Ones
  loaded from a saved review start folded, since they are already written; a new one never does.
- **The board sits in a full-width row**, taking whatever is left beside the move list, so the
  section is as wide as every other box instead of a narrow island between them. The track is
  `minmax(0,1fr)` rather than content-sized: a content-sized one took its width from the readout
  *under* the board and resized the board from move to move.
- **The move list is the board's height, and absolutely positioned to stay that way.** Three grid
  cells, not two — board, controls under it, list beside both in the board's row alone, so the
  controls' height does not push it past the board. `h-full` was not enough on its own: the row
  is auto-sized, so a long game made the list define the row and then fill it, and forty moves
  ran hundreds of pixels below the board. Out of the flow, the board alone sets the row height
  and the moves scroll inside it. On a phone none of this applies: everything stacks and the list
  is capped at 28rem.
- **The move list scrolls itself and never the page.** Keeping the move you have just
  stepped to in view is `scrollIntoView({ block: 'nearest' })`, which is also what made the
  game view unusable on a phone: it scrolls *every* scrollable ancestor up to the document,
  and on a phone the list is stacked under the board rather than beside it — so each move
  dragged the board off the top of the screen to bring the list into view. Every move of
  every game did it. `MoveList` applies the same rule by hand to its own scroller, measured
  with `getBoundingClientRect` rather than `offsetTop`, which would be relative to whichever
  ancestor happens to be positioned — and that differs between the two layouts. Checked
  against a real layout: a row already in view does not move it, one past either edge comes
  flush to that edge, the list lands on the identical `scrollTop` either way, and the page
  stays where it was instead of jumping 1500px.
- **The tag picker holds its own open state per entry.** Deriving it from "has no tags yet" read
  well and behaved badly: picking the first tag closed the picker under you, and tagging a move
  usually takes more than one. It is a button and a conditional, not `<details>` — React nulls
  `currentTarget` on a toggle event, and reading it there crashed the page.
- **Evaluations are stored from your side and shown from White's.** The two frames exist for
  different jobs: `cpLoss` has to mean what *you* gave away and `classifyMove`'s guards ask
  whether *you* were already lost, so everything stored and every rule is in your frame. Boards
  are not — positive favours White whoever is reading — and a Black player shown a raw stored
  `−2.2` reads "I am winning" when it means the opposite. The conversion happens at the point
  of display and nowhere else: `formatEval(cp, color)` in `lib/review.ts` for a number, and
  `boardWord(end, color)` in `lib/shape.ts` for the one thing that names a *side*. The export
  keeps the stored frame, which is what its field comments say.

  **Anything that names a colour is a display of an evaluation, and the eval graph's caption
  proved it the hard way.** `boardWord` read a stored end-of-game evaluation as though it were
  already White's and so named the wrong side on every game played as Black — 14 of the 24
  games that show the sentence at all. It survived because it sat in a line where nothing
  else needs the frame: a band name is true from both ends of the board, so "best you stood:
  winning" reads correctly either way and only the colour was wrong. It sat directly under a
  chart that converts correctly, which is what finally made it visible — the caption said
  Black while the fill above it said White. The lesson is the rule above restated: a band is
  frame-free, a number and a colour are not.
- **One depth, `ENGINE_DEPTH` (21), and no picker.** It covers a game's analysis, the engine's
  choice on a move, the verdict on an alternative you typed, and the drill. Splitting it into a
  careful depth and a fast one was tried and was wrong: these numbers are read side by side, your
  alternative against the move you played, and two depths in one card make the comparison
  meaningless. A quiet middlegame position costs about 1.3s at 21, so a 40-move game runs about a
  minute and a half.
- **The measurement is stored; the judgement is derived.** This is the rule the whole
  analysis layer now follows. What costs engine time is kept — `cpBefore`/`cpAfter` on
  every move, and on a verdict how many candidates held, what was on the board, which
  moves were looked at. What is only an opinion about those numbers is recomputed on
  read: `normalizeAnalysis` re-derives every `??`/`?` and the counts, and `verdictsOf`
  re-derives the verdict kind. Thresholds are judgements and judgements move — `DECIDED`
  went from two pawns to three, `only-move` became `concrete-line` at two moves, level
  narrowed to a pawn either way — and each of those would otherwise have meant re-running
  the engine over every stored game to ask the new question with the old answers on disk.
  Changing a band is now a constant and a deploy. (`annotatedPgn` is the exception: it is
  a copy of the game written once, and carries the marks of the analysis that produced it
  until the game is analysed again.)
- **The verdict and the grade come off one table.** `TRANSITIONS` in `lib/bands.ts` has a
  row per fall carrying both what it costs and what it is called, so a severity and a
  descriptor can never drift apart — and the screen that explains them is one table with a
  column for each.
- **The verdict is a fall, not a starting point.** Where you landed is half the event:
  coming down from winning to a position that is still better is not the same as coming
  down to level, and neither is the same as coming down to lost. A label per starting band
  could only ever say the first of them. So `TRANSITIONS` is a table of from → to, and the
  breadth picks the column.

  | the fall | sharp | tight | stable |
  |---|---|---|---|
  | winning → better | missed the kill | slowed it down | let the win go |
  | winning → level | lost the thread | let it slip | threw it |
  | winning → worse | lost the thread | turned it around | threw it away |
  | winning → losing | lost a won game | lost a won game | handed over a won game |
  | better → better | missed the sharpest | took the slow road | eased off |
  | better → level | missed the follow-up | mishandled the edge | let the edge go |
  | better → worse | missed the follow-up | lost the plot | gave it away |
  | better → losing | lost it in one | lost it in one | gave the game away |
  | level → level | missed a chance | drifted | a loose move |
  | level → worse | missed the line | went the wrong way | a careless move |
  | level → losing | lost it in one | came apart | gave the game away |
  | worse → worse | missed the defence | defended badly | made it worse |
  | worse → losing | missed the defence | cracked | let it go |
  | losing → losing | missed the save | hung on badly | already lost |
  | anything → mated | walked into mate | walked into mate | walked into mate |

  The columns are three different failures, and the names say which: a `sharp` position
  had a line in it, so its names begin `missed`; a `tight` one had a few playable moves;
  a `stable` one forgave anything, so its names say what you did with all that room. Cells
  still share a name where the distinction stops carrying anything, but *where you landed*
  is no longer one of those places. `winning` and `better` used to merge `worse` with
  `losing` on the grounds that falling to either is the same mistake twice over — which
  `level` never believed, since it has always had a row for each, and which the data says
  is wrong: from better, a move landing in `worse` costs a median 342cp and one landing in
  `losing` costs 650cp, and both were called `missed the follow-up`, as was the one-band
  fall to level at 161cp. One name over a slip worth a pawn and a half and a collapse worth
  ten.

  That was the `sharp` column's doing more than the merge's. It named the *failure* —
  there was a line and I missed it — and said nothing about where the miss left you, so it
  read identically from `winning → level` and `winning → losing`: 105 moves under
  `lost the thread`, 154 under `missed the follow-up`, 181 under `missed the line`. The
  landings that end the game now say so, because a name that sounds like a missed
  opportunity is the wrong thing to read on a game that is already over: `lost it in one`
  where a playable game became a lost one in a single move, and `lost a won game` where
  what was lost was already won. The badge is coloured by where you fell *from*, which is the
  axis that says how much was at stake; the landing and the breadth are words beside it,
  because three hues is three things to decode on a row you scan.
- **The table is total, and most of it is unreachable.** A fault never leaves you winning
  (`classifyMove` will not mark one that does) and is never played from a position already
  lost, so the `winning → winning`, `losing` and `mate` rows exist only so that no
  evaluation anyone ever sees can fall through it. The screen that explains the table
  leaves them out; the code keeps them, because a table with holes is a crash waiting for
  the first position nobody expected.
- **`mate` is a band, and it is the floor.** An evaluation past half of `MATE_SCORE` is
  the engine counting moves to mate rather than material, and there is nothing below it to
  fall into — which is the whole reason it is worth separating from `losing`. There is no
  matching band at the top: a forced mate *for* you is just winning, and you cannot lose a
  game by climbing.
- **A move holds when it keeps your band, not when it stays within a mistake of the
  best.** The old rule asked a centipawn question where the question is a band one. From a
  won or better position a candidate must leave you at least better, from level at least
  level, from worse at least worse — so four pawns given away out of nine still holds,
  because it is still a won game, while half a pawn given away at level does not, because
  it crossed out of level. Winning and better share a floor: coming down from +6 to +2 is
  not losing something you were holding.
- **The engine says how much a move cost; the second pass says what kind of mistake it
  was.** "You dropped four pawns" does not distinguish being a rook up and giving it back
  from failing to find the only move that held a position worth four pawns — different
  mistakes, different training, and a tag table that cannot tell them apart sends you to
  the wrong one. The second pass reads three things off the position before each marked
  move: your **material**, the engine's **score**, and **how many of its candidates held**.
  The last of those is the breadth, and it decides which column of the transition table
  the descriptor comes from.
- **Breadth is three buckets, not two.** `sharp` is one or two moves holding, `tight` a
  few, `stable` everything the search looked at. `tight` rather than `open`, which reads
  as an open position — a real and different thing these need not be. Two was too coarse at the top: holding on
  three of five is a position with room in it, holding on all five is a position that
  forgave anything, and failing those is not the same failure. `sharp` is `narrow` on the
  account — two, because the same idea often has two move orders and a position with one
  answer written twice is still a position with one answer. `stable` is measured against
  what was *looked at* rather than against the setting, so three legal moves with three
  holding counts as having forgiven anything, which is what it did.
- **"How many moves held it" is one MultiPV search, not one search per move.** Asking the
  engine about each legal move separately would be forty searches and — worse — forty
  separate searches, which cannot be compared with each other any more than two depths
  can. One `MultiPV 5` search returns five lines scored against each other, and a move
  "holds" when `classifyMove` would not call it a fault, which is the same rule that
  marked the move in the first place.
  `analyzeLines(fen, depth, count)` is the entry point for both engines, `analyzePosition`
  is the one-line reading of it, and the cache records how many lines were asked for so a
  position with three legal moves does not look uncached for ever.
- **A dedicated search beats a shared one, and `reconcile` is where that is decided.**
  The reference used to be `moves[0].cp` from the MultiPV search itself, on the reasoning
  that comparing numbers across two searches is the depth trap in another costume. The
  trouble is that it puts two readings of one position on the same row. Both passes run at
  depth 21 and they do not agree, because MultiPV has to keep five lines alive and so
  searches each of them less: across 633 marked moves the two readings differ by a median
  of 20cp, and 17% of them land in *different bands*. That is what produced
  `better → level · stable 5/5` on a real row — the mark came from +101 (better) and the
  breadth from +87 (level), with the band edge at 100 between them, and the move you
  played was among the five that "held".

  So the first pass's numbers win wherever it has one. It evaluated two of these positions
  on their own: the one before your move, which is what best play is worth and is now the
  reference, and the one after it, which is what *your* move is worth and is now its entry
  in the candidate list. Everything else keeps its MultiPV score, because nothing better
  exists for it. The cost is real and is the old note's point: the list now mixes two
  searches. It buys the thing that matters more — the move you played is graded against
  the same number that marked it, so the two passes cannot contradict each other about it.
  Marked moves that counted as holding went from 45 of 242 to 0.

  Direction was the thing to check before trusting any of it, since a one-sided gap would
  inflate `sharp` by construction rather than measure it. Between two searches at the same
  depth it is close to even — median +4cp, single-PV higher in 57% of positions and lower
  in 37%, same band 93% of the time.

  The first reading of that said median 0cp and 17% band disagreement, and it was wrong,
  because the sample mixed depths: half the analysed games were still at the old depth of
  12 while the second pass has always run at 21. Matched pairs disagree about the band 7%
  of the time; the depth-12 ones disagreed 29% of the time and ran 54cp low on average. So
  most of what looked like a MultiPV artefact was a depth artefact. `reconcile` takes both
  depths and falls back to the search's own top line when the first pass is the shallower
  of the two — nothing in the data carries a shallow analysis now, but `ENGINE_DEPTH` has
  moved once already, and on the day it moves again every stored analysis is shallow.

  All of it is derived on read. `cpBefore`, `cpAfter` and the raw MultiPV scores are the
  measurements and all three stay on disk untouched, `best` included; every verdict
  already stored re-reads under the new rule for free, and nothing needs the engine again.
  One approximation is worth knowing: the first pass does not store *which* move it
  thought best, so the top line is shown carrying `cpBefore`. That is the value of best
  play either way, but if the two searches preferred different moves it is the value of a
  move the list does not name.
- **A multi-line search clears the hash first, and that is what makes a verdict
  reproducible.** The second pass turns small differences between candidates into a
  category, and a hash carrying the rest of the game moves those differences: one position
  in this data came back 5 of 5 holding on a cold engine and 2 of 5 after the first pass
  had swept the game — a different verdict for the same move, decided by what happened to
  run before it. `ucinewgame` before each MultiPV search makes every reading depend on the
  position alone. A single-line search keeps its hash, where the answer is one number and
  the first pass depends on the speed. It also means a stored `holds` from before this is
  not comparable with one after it, which is what the re-read button is for.
- **`holds` is at its least certain where the candidates cluster.** The count asks whether
  a move loses more than a mistake's worth, so five moves sitting within a few centipawns
  of the threshold all flip together: a move at +1.12 against four at ~0.0 is a 110cp gap
  against a 100cp rule, and a 15cp wobble takes `holds` from 1 to 5. The reading is sound
  where the field is spread and brittle where it is tight, which is one of the things the
  `×` is for.
- **Nothing written to Firestore may be `undefined`.** It rejects the whole document, not
  the field — so carrying a dismissal forward through a re-read as
  `dismissed: previous?.dismissed` failed every save with "Unsupported field value". The
  flag is added only when it is true. Optional fields are set, never assigned undefined.
- **The second pass runs on the marked moves only, and that is the whole reason it is
  affordable.** A MultiPV search costs five times a plain one — 6.2s against 1.3s at depth
  21, measured on real positions — so running it over a whole game would be four minutes
  against the first pass's two. Faults are 7% of your moves, about 2.7 a game, which puts
  the second pass at under twenty seconds. It also skips moves already judged, so it
  resumes rather than restarting.
- **An analysis carries the version that wrote it.** `ANALYSIS_VERSION` is stored on
  every analysis and `isStale` compares it; the dashboard's Engine filter has
  **Analysed by an older build** beside **Not analysed yet**, and such a game's depth
  badge turns amber and says `old`. It tracks the *measurements* only — the depth, and
  what is recorded per move. Every judgement is derived on read, so moving a band,
  renaming a descriptor or changing what counts as a fault leaves every stored analysis
  exactly as valid as it was. The rule: if re-running the engine would produce different
  **numbers**, bump it; if it would only produce different **words**, do not. Analyses
  written before the field existed are classified on read rather than migrated — depth is
  the only measurement that has ever moved, so `ENGINE_DEPTH` means version 1 and anything
  shallower means 0. `isComparable` is now this and nothing else, so one rule decides what
  belongs in an average. It exists because 138 analyses sat at depth 12 for months after
  the depth moved, invisible except to someone who went looking: a shallower engine finds
  fewer mistakes *and* scores them smaller, so they dragged every figure down in a
  direction nothing on screen could show. `markedMoves` and `ownMoves` in the analysis
  skill skip them too, which is where that went wrong in the first place.
- **Material is derived for every move, not stored.** The second pass records what was on
  the board for the moves it reads, which answers "what was in front of me when I went
  wrong" and cannot answer "how often do I go wrong a pawn down" — that needs the same
  reading for the moves where nothing went wrong, which is most of them. Storing it per
  move is the obvious fix and the wrong one: material is a pure function of `game.moves`,
  already on disk, so `materialByPly` replays the game once and has it for every ply of
  every game the app has ever seen — including the thousand the engine has never looked
  at. No re-run, no new field, no migration. Checked against all 712 readings the second
  pass had stored independently: the pawn difference agrees on every one, and so does the
  full inventory wherever the older verdicts carried it. The stored copies stay, because
  they are what the second pass measured and removing them would be churn.
- **The verdict keeps the board, not just the difference.** `pieces` holds what each side
  has, by type, kings aside — the difference falls out of it and the inventory answers
  what the difference cannot: whether the queens were off, whether this was a rook ending,
  whether a level position was level with two pawns each or two queens each. "Every
  mistake I make in a rook ending" is not a findable slice without it. `materialBy` is the
  older, thinner field and is still read for verdicts written before this.
- **The imbalance is figurines on the row and a sentence on hover.** `♟♟ / ♝` is read at a
  glance where "2 pawns for a bishop" has to be read; the row is scanned, not studied, and
  the words are a `title` away. Only the side that is up is drawn — the same thing a
  captured-piece strip shows, and the only part carrying information. Solid black
  figurines only: one colour renders the same in every font, which is the trap the board
  itself hit with hollow white glyphs.
- **The candidate moves are kept, not just counted.** The search has already found five
  moves and scored them; throwing them away left "two of five held" answering a question
  nobody has in front of a board. The question is what to play instead, so the row expands
  to the moves themselves, the ones that held in green. It costs nothing — the work was
  done to produce the count.
- **What your opponent did is already in the stored analysis, and nobody was asking.** The
  first pass evaluates the position before and after each of *your* moves, so their reply
  sits bracketed between your `cpAfter` and your next `cpBefore`, both already in your
  frame. `opponentMoves` reads it out; `giftsFrom` names the replies that handed you a win
  you did not have. No extra search, no extra field, no re-analysis of a single game —
  which is why it is derived rather than stored, like everything else here that can be.
- **A material count has to say what it is counting.** `+3` is a knight to one reader and
  three pawns to another, and those are not the same position — reading "+1 material" off
  a row tells you nothing you can picture. So the verdict stores both: `material` in pawn
  units, which is what the rules weigh, and `materialBy`, the count per piece type, which
  is what gets written out. "a pawn up", "a rook for a knight", "level". It earns itself
  immediately on real data: the game that scored `+3` turns out to be *a bishop and 3
  pawns for a knight*, and one that scored `0` is *2 bishops for a knight and 3 pawns* —
  which is the two-bishop endgame the number flatly denied was anything at all.
- **Material is the thing the eval is not.** A score runs ahead of the material when the
  advantage is an attack, two bishops, a passed pawn — something you have to keep playing
  for. So `threw it` needs either a decisive material edge (`DECISIVE_MATERIAL`, a piece)
  or a score that is simply the material (`MATERIAL_SLACK`), and everything else winning
  is `lost the thread`. Both halves were needed: without the first, a piece up with an
  attack on top read as positional — including the one game in the data that was
  unarguably thrown; without the second, two pawns up scoring +2.6 read the same way.
- **A game has a descriptor too, and the result is a poor substitute for it.** A win is a
  forty-move squeeze or a gift on move nine; a loss is one you were never in or one you had
  won. W/D/L puts those together. `lib/shape.ts` takes them apart, off data already on
  disk: `cpBefore` and `cpAfter` for every move of yours, laid end to end, *are* the
  evaluation at every half-move the game passed through — your move and then the reply,
  alternating, all in your frame. Nothing is stored and nothing is re-run.

  It is the move descriptor one level up, and deliberately the same shape: a table of
  **arc** × **texture**, where the arc is what became of the lead (`kept control`, `recovered`,
  `threw it`, `never had it`, `shared`) and the texture is how many times it actually
  changed hands (`steady`, `turned once`, `traded`). Two of the fifteen cells cannot
  happen — you cannot throw a won game or rescue a lost one without the lead moving — and
  are named anyway, for the reason `TRANSITIONS` keeps rows no evaluation reaches. The
  names avoid the move vocabulary on purpose: `threw it` and `lost the thread` already mean
  something precise about a single move, and one table reading like the other would suggest
  they are the same kind of thing.

  The series is clamped to ±1000 like the accuracy figure, or a single forced mate would be
  the whole of a game's measured movement; and the texture counts crossings of the *level
  band* rather than of zero, since drifting either side of 0.00 is not the lead changing
  hands.
- **The result leads and the ending breaks the tie; the graph says how you got there.**
  The arc read the final evaluation at first, on the reasoning that the graph is the honest
  story and a game lost on the clock from a won position is still one you held. On the row
  it appears on, that reads as a contradiction: `stole a wild one` against a loss, `a wild
  draw` against a win — both of which turned up. So the result picks the family (a win is
  `kept control` or `recovered`, a loss is `threw it` or `never had it`, a draw is `shared`) and
  `peak`/`trough` colour it in. No name can disagree with its own result now, checked across
  every analysed game.

  Where the two genuinely disagree — 4% of games, every one a flag, a repetition, an
  abandonment or a resignation — the *ending* names the game outright, because that is
  what actually settled it and no reading of the evaluations will ever say so.
  `saved by the flag` is a game you were dead lost and won on the clock; `they resigned a
  draw` is an opponent who did not find it; `resigned a level one` and `flagged a won game`
  are the same thing from the other side, and both are in this data. The arc survives as
  the supporting figure — a game is still `recovered` on the grid when the flag saved it,
  which is true — and the panel's own list counts the name the game carries, so those few
  appear as themselves rather than hiding inside a cell.

  The table carves the real data: 13 of 15 cells populated over 270 games, the two empty
  ones exactly the impossible pair, and the arcs almost pure against the result — `kept control`
  won 99%, `threw it` won 0%, `recovered` 95%.
- **The series stops where you last moved, which is not always where the game ended.**
  The first pass evaluates the position before and after each of *your* moves, so your
  opponent's reply is normally caught by the `cpBefore` of the move you played next —
  and when the game ends on that reply there is no next move of yours, so the final
  position was never evaluated at all. **44% of analysed games end that way**, always by
  exactly one ply.

  That made `offBoardOf` lie. Naming one of those asserts what the board said *at the
  end*, and a real game had 42 plies played, the last reading taken at ply 40 showing
  −9, and the move nobody saw was the piece blunder that made the opponent resign: the
  board "said draw", so the game was called `they resigned a draw` about a game that had
  stopped being drawn one ply earlier. It is exactly where the gap bites, too — a player
  who resigns straight after moving is usually resigning *because* of the move, so the
  one ply missing is the one that explains the ending.

  So `measuredToEnd` guards it: no off-board name unless the last ply of the game is one
  with a reading, and the game keeps its arc, which is read from what was measured. It
  cost 9 of 33 names and every flag and walk-away survived, because those end on your own
  move. The cure rather than the guard would be for the first pass to evaluate the final
  position too — one more search per game — but that changes what is stored, so it would
  bump `ANALYSIS_VERSION` and mark every analysed game stale.

- **Where a game turned is a number it already had.** `settledAt` walks back from the
  end to the last point in a different band from the one the game finished in — which
  is the moment *every* arc is named after, whichever arc it is: a game you recovered
  settled when you stopped losing, one you threw settled when you stopped winning, one
  you never had settled when it went. So the phase holding that point is the phase the
  game turned in, and `decidedIn` needs no rule per arc. The graph says "lost it in the
  tactical / strategic duel" where it used to say "settled with 23% left" — the same
  measurement, one of them in a form you have to convert before it means anything.
  `DECIDED_IN` is a second set of arc labels rather than `ARC_LABEL` with "in the" after
  it, because "never had it in the opening" says the wrong thing and "shared in the
  endgame" says nothing. It reads as well as you have named your phases, which is the
  point of their being yours.

- **The phase table answers which phase costs you games.** It is two splits of the same
  slice side by side: won, drew and lost by the phase a game was **decided** in, and by the
  phase it **ended** in. They are different questions, since most games lost in the duel
  are played on into the endgame. Each count is the filter for itself (`decidedIn`,
  `?decided=`), so the phase's name is no longer a button: it could only have meant one of
  the two. The clock and engine columns came off; `computePhases` still works them out
  because `/api/export` returns them.

  `decidingPhaseOf` is the phrase on the game's own graph, so the two cannot disagree, and
  only analysed games have one, which is why the heading counts the rest. **Where the board at
  your last move was still sending the point elsewhere, the end decided it**: a won game
  you flagged was not lost in the opening where you won it. `tellingOf` moves `settledIndex`
  to the last point for those, so the sentence on the game changed with the table.

- **A game whose result the clock changed is its own row, Decided by clock.** Flagging a
  won game is not giving it back in the endgame, and filed there it was noise over the
  figure the table is for. It is only the games where the board was **not** sending the
  point that way: a won or level game lost on time, or a lost or level one won on time. A
  game already lost on the board and then flagged stays in the phase that lost it. Every
  flagged game went in at first, under the name Flagged, and that took 154 of 271 time
  losses out of the phase that cost them. A flagged game nobody analysed is not placed.

  **Decided in is with, without or either**, the *On the board* chips one panel along,
  because leaving those games out is the press that matters. `decidedIn` is a list,
  `16-30` and `-clock`: any of the ones picked and none of the ones struck out, so a game
  nobody analysed stays in. `cycleDecider` is the one press rule, used by the chips and by
  the counts in the table.

- **The openings table says which move a line is usually decided on.** `averageDecidingMove`
  is the same turning point as a move number, averaged over the row's analysed games, without
  the ones the clock decided.

- **The screens that explain a rule render the rule.** `AnalysisSettingsPanel` draws
  `TRANSITIONS` and `GameShapePanel` draws `GAME_NAMES` and `OFF_BOARD`, rather than
  describing them in prose beside the code. An explanation written separately explains what
  the rule used to be — which is why `offBoardOf` stopped being a cascade of `if`s and
  became a table the moment it had a screen: the cascade worked and could not be rendered.
- **The shape filter carries two widths in one field.** `shape` holds `arc:held` or
  `name:a clean win`, because "every game I threw" and "the particular way I threw that one"
  are the same question at two zoom levels, and a second dropdown for the second would be a
  row of the filter panel for something nobody asks twice. An unknown value is dropped on
  read rather than passed through, so a hand-typed URL cannot invent a category; an
  unanalysed game matches neither, since there is no graph to read. The panel's own rows are
  the other way in, the same habit as a variation row and a phase count: the figure you are
  reading is the filter you want next.
- **The graph is drawn from White's side, and the figures beside it have no side at all.**
  The player's frame was tried first, because "how did this go for me" wants up to mean
  good. It put two frames in one panel: a line rising to the right beside a figure reading
  −9.0, since every number on that page goes through `formatEval` and that flips. One of
  them had to move and the one with company stayed — the readout under the board, the
  engine panel and the review are all White's, as is every chess site. The axis names the
  colours and marks which one is you, and the figures are *band names* rather than numbers:
  "best you stood: winning" is true from either end of the board. The panel is folded by
  default and remembered, like the dashboard's.

  It is drawn the way a chess site draws one, because the first attempt was not and read as
  a widget: the chart runs flush to the panel's edges with `-mx-5`, like the two wide
  tables, since a chart inset by five millimetres of card looks like a control rather than
  the thing you came for. The fills are the dominant element and the line is thin over
  them. The phase dividers are the app's own `GAME_PHASES`, so the chart can be read as
  "this went wrong in the duel" rather than "four fifths of the way along" — only the ones
  the game actually reached, labelled under the stretch each owns, and the labels drop to
  their move numbers below `sm` because five words do not fit across a phone.

  Everything that must not be stretched lives *over* the SVG rather than inside it. The
  chart is `preserveAspectRatio="none"`, so a circle in its coordinates is an ellipse at
  whatever width the panel happens to be and text is worse; the colour markers, the phase
  labels and the engine's marks are absolutely positioned HTML on top. The marks are held a
  hair off each edge — one on the last move of a game is centred on the chart's own border,
  and half a dot outside it reads as a rendering fault.
- **The slice's verdicts are a dashboard panel, read from storage.** Every figure in it
  comes off disk — the verdict is derived from the marked move and the stored `holds`, so
  the table is there the moment the page is. What it cannot invent is a reading for a move
  nobody has asked about, which is why the coverage is in the heading rather than implied:
  a mix drawn from a tenth of the marked moves is a mix of whichever tenth happened to get
  opened, and a panel that did not say so would be quietly lying about a sample.
- **The panel is a summary and a detail, not two columns of equal billing.** It was
  eighteen descriptor bars beside a four-row grid, which made the grid an island in a
  column of whitespace half the height of the bars — and they are not equal things. The
  grid goes first, sized to its contents rather than stretched, best band at the top the
  way the transition table itself reads, and carrying its own margins: the bottom row is
  the figure anyone actually quotes off this panel, how a whole slice splits between a
  line to find and a position that forgave anything, and without it that had to be done
  by eye down a column. The list runs underneath, two columns deep, so eighteen names are
  nine rows. The grid then earns its place twice over, because it is also the legend — a
  descriptor's bar is drawn in the colour of the badge for the band it was said of, so
  the two halves of the panel read as one thing.
- **A descriptor says what it is the name of, on hover; the bar says which were yours.**
  `missed the line` is a cell of the transition table and means nothing on its own, where
  `sharp · level → worse` is the whole definition. It is a tooltip rather than a line on
  the row because the descriptors do not share evenly: twenty-nine of the thirty-two name
  cells of a single row and would read fine inline, while `walked into mate` names
  fifteen — so printing them would be four lines of noise on every row to serve the one
  that needs it. The recipe also drops the half of each row that exists only to make the
  table total, since a marked move never leaves you better off than you were:
  `losing → winning or better or level or worse or losing` is `losing → losing`.

  Three descriptors are said of two different bands, and for those the recipe raises the
  question it cannot answer by itself — `gave it away` is a stable fall from better *and*
  a stable fall from level, and which of them were yours is the part worth knowing. So
  `verdictTally` keeps the bands behind each descriptor, the bar is drawn in segments,
  and the tooltip prints your count against each line. Only where the lines have distinct
  bands: `missed the line` is two lines both from level, and a count against each would
  be the same figure printed twice. A band you have no readings from keeps its line and
  loses the figure, because the recipe is what the descriptor *is* and `— 0` five times
  over is not worth reading. For the other twenty-nine nothing changes: one band, one
  colour, no figures to disambiguate.
- **The second pass gets a slice-wide run; the first pass still does not.** The rule
  against batching was about cost, and the two passes do not cost the same: analysing a
  game is eighty positions, reading its marked moves is about three. A hundred games is
  minutes rather than hours, and the run is resumable — it skips what has been read, so
  stopping it loses nothing. It still says how many positions it is about to search before
  it starts, and it still stops on demand. The first pass has a queue rather than a slice-wide run,
  which is a different thing: a queue is still games you picked one at a time.
- **A verdict can be thrown out, and the rejection is stored.** `dismissed` is a flag
  rather than a delete, because running the pass again must not hand back a reading you
  have already rejected — and the row stays on screen, greyed, so it is on record as
  rejected rather than quietly gone. The ingredients sit beside the verdict on the row
  (`+1 material · 2 of 5 held`) for the same reason: it is a judgement, and you should be
  able to see what it was made from before accepting it.
- **Verdicts live in `verdicts` on the game, keyed by ply**, like `drills` — a `merge`
  write on a map field merges keys, so judging two more moves never clears the rest, and
  keying by ply survives a re-analysis.
- **Analysis is one game at a time, and you say which.** A batch panel over the filtered
  slice used to sit on the dashboard, and the trouble with it was how easy it was to point at two
  hundred games — hours of compute for games you were never going to read. There is still no
  control that means "all of these": the game list's own `⚙ analyse` is per row, and it shows only
  on a game the engine has never seen, so what gets analysed is still a series of decisions about
  particular games. What changed is only where the decision can be made. `EnginePanel` still
  gathers everything the engine does to one game in one box: what it found, where it runs, the
  button, and the annotated PGN. The depth tag stays up in the title, because that is a status of
  the game rather than part of the engine's controls.
- **One queue owns the first pass, wherever it was started from.** There is one Stockfish
  worker, and `terminateEngine` rejects everything in flight — so two `analyzeGame` calls
  against it are not merely slow: whichever finishes first kills the other on its way out.
  Reaching the control from a list is what made that reachable, since a list invites
  pressing twice. `lib/analysis-queue.ts` is therefore the only caller of `analyzeGame`:
  the row's button and the game page's both enqueue, the second press shows its place in
  the line, and **every** screen that lets go of the engine checks `queueBusy` before
  terminating it.

  Every screen, which it was not: `EnginePanel` and `VerdictPanel` had the guard and
  `ReviewEditor` and `/learn` tore the worker down on unmount unconditionally. So
  reading a game while its neighbours analysed — the exact thing the queue exists to
  allow, and exactly what you do while waiting — killed the run, and did not merely stop
  it: `terminateEngine` rejects the position in flight with a plain error, so the game
  was recorded as **failed** and the next one was started and killed in turn. In
  development it never even got as far as leaving the page, because StrictMode fires that
  cleanup on mount. Found by queueing two games on a fresh account and opening a third. It lives in a module rather than a page's state because the work is not the
  page's — a run started from a list has to survive opening one of those games to read it,
  which is exactly what you do while waiting, and a loop left in an unmounted component
  would go on writing to Firestore with nothing on screen to say so. The engine is left
  running between games on purpose: starting the worker costs a second and games from one
  opening share most of their early positions, so the FEN cache is worth more here than a
  clean slate, and the single-line searches of the first pass do not depend on the hash the
  way a MultiPV one does.
- **A stopped run leaves the screen at once, and a stopped run never counts as a failure.**
  `analyzeGame` only looks at `shouldStop` between positions, which is something over a
  second, so a control that waited for the unwind would sit there saying "Stop analysing"
  long enough to read as a click that missed. The queue drops the game from its state on
  the press instead — nothing is written until a game finishes, so there is nothing to
  take back — and ignores the progress callback from the position still in flight, which
  would otherwise put the game straight back. The failure it records is likewise guarded by
  that flag and not only by the exception type, because stopping is not the only way a run
  ends early: a second pass elsewhere calling `terminateEngine` rejects the position in
  flight with a plain error, and a game you stopped yourself must not then be labelled as
  having failed.
- **A clock reading says whose it is.** The readout under the board carries two numbers that
  both belong to the move highlighted on it — already played — and on an opponent's move they are
  *their* think and *their* clock. Left unattributed they read as being about the move you are
  looking for next, which is the opposite of what they mean, so they are written as a sentence:
  "Your opponent took 33s here, 10:01 left". Time left is formatted as a clock (`formatClock`,
  10:01) rather than raw seconds; time taken is a duration, which is a different thing and reads
  differently.
- **Every evaluation on screen shows both ends.** Where a move left you says nothing without
  where it started: `+7.4` reads as a disaster until you see it was `+6.0 → +7.4` in a game
  already gone, and worth no part of a review. That holds for the candidate chips, the entry
  header, each alternative and the drill.
- **The move you played is re-evaluated in the review form**, alongside your alternatives, and the
  entry header shows that rather than the stored numbers once it lands. The stored pair was
  written by whatever depth analysed it at the time — games analysed before the depth settled at
  21 still carry 12 — so leaving it on screen next to a depth-21 alternative invites exactly the
  comparison that cannot be made. The before position is
  shared with every alternative, so this costs one extra lookup per entry.
- **The engine says where to look; the review says why.** `reviewQueue` is analysed games with a
  blunder or mistake and no review yet, blunders first, which is what the "Review next game"
  button follows.
- **`lib/scope.ts` joins the criteria to the opening filter**, so the dashboard's list and the
  game view's Newer / Older / Next unreviewed walk exactly the same slice in the same order. The
  game view takes the filters from the query string it was linked with.
- **`matchesCriteria` in `lib/game-filters.ts` is the single scope rule** — site, colour, time
  control, date window, rating band, the phase a game ended in, whether you have reviewed it and
  which tag that review carries. Date windows carry months *or* days, so "1 week" is seven days
  back rather than a fraction of a month.
- **Analysis filters by time control, not time class.** 10+0 and 15+10 are both "rapid" and behave
  nothing alike on the clock, so `timeControls` holds canonical ids (`180+2`) and `timeControlKey`
  reconciles chess.com's `600` with lichess's `600+0`. The dashboard offers only the controls
  present in the stored games, via `timeControlsIn`. The *sync* path still speaks time classes,
  because that is what both provider APIs filter on. The dashboard and `/api/export` both run it, so a slice you read on screen and a slice I pull over HTTP can never
  drift apart. A game with no recorded rating survives a rating filter rather than vanishing.
- **Reads are cache-first, because Firestore bills per document.** The dashboard needs the whole
  games collection, so a server read per page view burns the free daily quota in a few dozen
  visits — it was actually exhausted once during development. `db` is built with
  `persistentLocalCache`, and `readDocs` in `lib/firestore.ts` tries `getDocsFromCache` before the
  server. Note that `persistentLocalCache` alone changes nothing: `getDocs` still queries the
  server and bills for every document, so the explicit cache read is the part that saves quota.
  Syncs write through the cache, so it is only stale if another device synced; the dashboard's
  Refresh button and the `fresh` option force a server read. The cache is built with
  `cacheSizeBytes: CACHE_SIZE_UNLIMITED`, which turns the LRU collector off outright: every
  eviction is a billed read later, the whole collection is a few hundred small documents, and the
  SDK never starts its `Collect garbage` scheduler when the threshold is -1, so a tab that is not
  primary has one fewer background job to fail at.
- **One Firestore log line is filtered out, and it is the only one.**
  `Failed to obtain primary lease for action 'Backfill Indexes'` is noise the SDK makes and then
  handles itself. The index backfiller wakes on a timer in every tab and opens a
  `readwrite-primary` transaction; with `persistentMultipleTabManager` exactly one tab holds that
  lease, so elsewhere `IndexedDbPersistence.runTransaction` writes the line straight to
  `console.error` and throws a FAILED_PRECONDITION its own scheduler catches and ignores. Nothing
  is lost — the primary tab does the work — and this app configures no persistent cache indexes,
  so there is nothing to backfill at all. Normally the scheduler is stopped as soon as a tab stops
  being primary, and the line escapes only between losing the lease and that stop landing, which
  is why it appears sporadically rather than every minute. Nothing can turn it off: the backfiller
  opens the transaction before checking whether an index exists, `onLog` adds a handler *alongside*
  the console one instead of replacing it, and `setLogLevel('silent')` would take every real error
  with it. So `silenceLeaseHandoverNoise` in `lib/firebase.ts` drops that sentence when it carries
  the `@firebase/firestore` tag, and passes everything else through — a backend that cannot be
  reached, a rules rejection, an app error of our own. Left in, it is also what inflates the Next
  dev overlay's issue count while the app sits open. `CACHE_SIZE_UNLIMITED` already removes the
  `Collect garbage` half by never starting that scheduler.
- **A failed read shows itself instead of spinning.** Every page load went through a bare
  `.then`, so a Firestore failure — the daily quota, a dropped connection, rules — left the page
  on its spinner forever with nothing but an unhandled rejection in the console. Each page now
  catches, renders `LoadError` with a Try again, and clears the error inside the promise callback
  rather than synchronously in the effect, which would cascade renders.
- **An uploaded game is a game.** A pasted PGN becomes an ordinary document with
  `source: 'upload'`, so the board, the engine, the review, the drill and the patterns all work
  on it without knowing where it came from. Its id is
  an FNV-1a hash of the moves and the players, so re-uploading the same game merges onto the same
  document and a review written on it survives. `Source` splits into `ProviderSource` for this:
  syncing only ever speaks about the two sites, and an upload has no endpoint to fetch from.

  **`any` means any, and for a while it did not.** `matchesCriteria` dropped an uploaded
  game from every slice unless the Site row asked for `upload` by name, on the reasoning
  that a game you brought in to study is not your record and would make every split
  answer a different question from the one it claims to.

  That reasoning is still true and it was the wrong place to act on it. The chip says
  **any** and meant two of its three values — a control whose word and behaviour
  disagree, which is worse than one that counts something you did not want: a figure you
  disagree with can be seen and narrowed, where games that were never there cannot. It
  was also a rule only `game-filters.ts` knew, so the row offered three values and
  silently meant two.

  So the filter is only the filter. Narrowing to Chess.com or Lichess is how your own
  record is read, and both exclude uploads by simply not being `upload` — the ordinary
  meaning of the row rather than a special case inside it. The **rating history** takes
  uploads into pools of their own: one per rating list, and `upload:classical` for the
  games that name none.

- **An OTB game says which list it was rated on.** `ratingList` is a name: `FIDE rapid`,
  `Chile`, `USCF blitz`. FIDE's three are offered, any other is typed once and then offered,
  and `ratingListOf` keeps one spelling of each. It is set for a whole paste, a row, or in
  Edit details, and never guessed from the clock. `poolKey` in `lib/ratings.ts` is the one
  rule for which rating a game counts towards, so the chart, a plan, the sum by opening and
  the export cannot mix two lists. `ratingList` (`?list=`) is the filter, `none` for no list.
  A game carries one list, so one rated by two federations counts in the one you pick.

  **The stored history drops OTB days the games no longer support**, the one exception to
  only ever adding: naming a list moves a game out of the pool it was in. Imported games are
  never aged out, so the rebuild is the whole truth about them.

- **Uploads are a section, not a box at the bottom of the profile.** Pasting a PGN lived
  among the linked accounts and the analysis settings — a page about who you are and how
  the app reads your games, which an uploaded game is neither. `/uploads` is the panel
  plus the list, and the list is half the point: an upload's id is hashed from its moves
  so pasting the same game twice merges rather than duplicating, and until there was
  somewhere to see them there was no way to know what that had left you with.

  The row says the clock or says **no clock** in amber, and the heading counts the second
  kind — because that is work left rather than a statistic, and it is the one field only
  this page's game view can supply.

- **A paste is read 200 games at a time**, `MAX_GAMES` again, since a file of games is a
  write for each. What is past that goes back in the box once the first are in.

- **A paste is read into a table, and only Import writes.** A lichess study export is
  sixty chapters, and some of them are not games of yours: a tournament's header
  chapter with no moves, a game you were reviewing for somebody else. So Read gives one
  row per game — the date, who played, your side, the result, the clock — and a row can
  be dropped, turned to the other side, dated and given a clock before anything is
  stored. *Clock for all* is there because an over-the-board PGN almost never carries a
  `TimeControl` and a tournament's games share one.

  Three things a study export carries used to cost whole games, and `readablePgn` and
  `parseUpload` deal with each. Two comments back to back — what you wrote, then the
  arrows — which chess.js refuses, so they are merged: that alone was 38 of 51 games. A
  draw written `0.5-0.5`. And `Date "????.??.??"`, which filed the game under today;
  `UTCDate` is read next, and a row with neither is outlined in amber.

  **Which side is you** has a third answer after the usernames: the name that plays in
  at least half of the file's games (`regularPlayer`), because an over-the-board game
  names you as you are rather than by any username — and then the study's `Orientation`,
  which is how lichess turned the board and is sometimes the opponent's side, so it
  comes last.

- **An upload's opponent and round are yours to correct, in the table and after.** A
  study chapter often names a player `?`, and a game against `?` cannot be found again
  in a list, so the opponent is a box in the import table and in the game's Edit form, and
  the uploads list flags `no name` in amber the way it flags `no clock`. `isUnnamed` is
  the one test for it — `?`, empty, or the colour `parseUpload` fell back to.

  **The round is stored and it also decides `playedAt`**: noon UTC of the day plus a
  minute per round (`roundTime`). Every list here already sorts by `playedAt`, and so does
  the rating history, so a tournament reads in the order it was played without one of
  them learning what a round is. Noon keeps it on the same chess day in every time zone,
  and a study's `UTCTime` is ignored once there is a round, since it is when the chapter
  was written. The import table is sorted the same way on Read and not re-sorted while
  you type into it.

  A re-paste whose PGN names no opponent or no round keeps what was typed, the rule the
  clock already follows: `saveGames` leaves those fields (and `playedAt`, with the round)
  out of the write.

- **A game you brought in can be told what clock it was played at.** A pasted PGN usually
  carries no `TimeControl` — a game off a board, one out of a book — so it arrives with
  none, and a game with none falls out of every clock reading *and* out of the Control
  row, which is built from the controls the games actually carry. Nothing can look it up;
  the only place the answer exists is you.

  So the **Control** fact on an uploaded game is an input. Only on an upload: a synced
  game's clock is what the site reported, and an editable field there would invite
  correcting a fact rather than supplying a missing one.

  **It is typed the way it is spoken.** `parseControlInput` is the inverse of
  `formatTimeControl`, and it has to exist because the two are different units — a stored
  id counts the base in seconds (`1800+30`) where every player writes minutes. Asking
  someone to type `1800+30` would be asking them to do the conversion the app already
  does in the other direction. A bare `30` is `30+0`, since a control with no increment
  is written without one; anything it cannot read is refused rather than guessed at,
  because a control nobody meant would put a chip in the Control row that nothing
  matches.

  `timeClass` is written beside it and comes from `timeClassOf`, the rule the upload path
  already uses. A second answer here would make the game view the only place in the
  collection where a control and its class could disagree.

  **There is no list of controls to add one to**, which is the answer to "add 30+30 to
  the filters": `timeControlsIn` derives the row from the games, so setting the control on
  a game is the whole of adding it, and it appears on every screen that draws the filter
  panel at once.

  **An upload's facts are one form, saved by a button.** They began as four controls
  that each wrote themselves — the clock on a chip press, the opponent, the round and
  the rating change on leaving a box — which is the opposite of how everything else here
  is edited and meant a typo was on the server before you had finished it. `UploadDetails`
  shows them as facts; **Edit** turns the date, round, opponent, both ratings, the result,
  the clock and the rating change into one form, and **Save** is one `updateUpload`. The
  clock keeps the chips of the controls you already play beside a typed box, for one none
  of your games carries yet. `uploadPatch` is the rule, pure and tested: it names the
  boxes it cannot read rather than saving around them, a cleared round or rating change
  becomes a `deleteField`, and a new day or round re-places the game with `roundTime`.
  The moves and the side are deliberately not in it — the analysis and the review are
  about your moves in this game, and changing either would leave them describing another.

- **One list of sections, and Back goes where you came from.** Three screens were naming
  the app's own parts: the home page had a table of nine cards, every detail page had its
  way back written into it, and nothing anywhere knew what the others were called. So a
  game opened from `/uploads` said `← Dashboard`, which is not where you came from, and
  getting from a plan to the mistakes dashboard meant going through a page whose whole
  job is to be left again.

  `NAV_SECTIONS` in `lib/nav.ts` is the one table, read by all three: the menu, the home
  page's cards, and the rule that works out what Back should say. A tenth section arrives
  in all of them at once rather than in whichever somebody remembered.

  **The link that opens a page says where it came from**, in one `from` parameter holding
  a path and nothing else. What comes back out is **checked against the table rather than
  trusted** — `readFrom` refuses anything that is not a path, that begins `//`, or that
  names no section — so a hand-typed `?from=https://elsewhere` falls back to what the
  page would have said on its own. That fallback is the old hardcoded link, which is why
  an old bookmark still lands somewhere sensible.

  **The filters go back with it, for the sections that read one.** `filtered` on a section
  says so, and `backTarget` re-attaches the query — arriving at the dashboard with the
  filters cleared is not returning to the slice you left, which is the whole reason the
  game view carried them in the first place. Not onto a page *inside* a section: a plan
  has its own address and no use for a colour filter.

  **The slice walk carries it too.** Newer, Older and Next unreviewed stay inside one
  visit, and `search` is rebuilt from the filters alone — so without `trail` the `from`
  was dropped on the first of them and Back quietly became Dashboard half way along a
  list opened from somewhere else.

  `/games/{id}` is deliberately in no section: it is reached from six of them and belongs
  to none. A check walks `src/app` and asserts that it and the sign-in page are the only
  two routes the table does not own, so a new page cannot quietly draw a menu that cannot
  say where it is.

- **The menu replaces `← Home`, which was not a way back.** It was the only way out of
  any page, and it led to a list of the sections — so moving between two of them was two
  navigations through a page that exists to be left. The menu is that list where you
  already are: a panel off the header, the current section marked, closing on a press, on
  Escape and on the backdrop, which are the three ways anyone tries. A panel rather than a
  dropdown because it has to work on a phone, where the header is the only chrome there
  is.

  The burger is **drawn rather than set as ☰**, the board's own lesson about glyphs: a
  character renders differently per font and can render as nothing at all, and an empty
  box on the one control that opens the navigation is the worst place for it. Sign out
  moved into the panel's footer beside the build, since it is a thing you do once and was
  taking header room from the page's own name.
- **One depth or the number means nothing.** Centipawn loss and the think-time bands only count
  games analysed at `ENGINE_DEPTH`. A shallower engine finds fewer mistakes and scores them
  smaller, so mixing depths would have shown a step change at the moment the depth settled at 21
  and older games kept their 12 — an improvement that was really a tooling change. `isComparable`
  is the one rule, and both readings say how many games they are built from.
- **Below ten analysed games there is no trend, rather than a small one.** The accuracy figure
  compares the last `TREND_WINDOW` games against the ones before, and two windows of one game
  each would report "higher than the run before it" about a single bad evening. `MIN_TREND_WINDOW`
  refuses that: under ten analysed games it shows the plain average and says what a comparison
  would need.
- **Accuracy measures inside a ±1000 window, not the stored `cpLoss`.** Evaluations run to
  `MATE_SCORE` (10000), so one move walking into a forced mate scores a loss near 9,800 — in a
  44-move game that is 223 added to the average by that move alone. It showed: a real nine-game
  slice read 126 when the honest figure was a fraction of it, and on the fixture that reproduces
  it, two mates in nine games move the average from 84.6 to 39.1. `cappedLoss` squeezes both ends
  into ±1000 first, which is what lichess does, and it brings a second thing the app already
  believes: a slip made when you were already lost comes out at zero, because both ends pin to the
  same wall — the rule `classifyMove` follows when it refuses to mark a blunder in a lost
  position. It is derived on read from the stored `cpBefore`/`cpAfter`, so nothing needs
  re-analysing. Per-move losses are also floored at zero: a move the engine likes more afterwards
  is not credit against a blunder elsewhere.
- **The long end of think time is three bands, not one.** In a slow control most moves land past
  a minute, and a single "over 60s" bucket held more of the game than every other band together —
  which says nothing about when things go wrong. It splits at 180 and 300 seconds, and the labels
  turn into minutes there, because "1–3m" is read at a glance where "60–180s" has to be converted
  first. Each band owns its lower bound and not its upper, so there is no second where a move
  belongs to two.
- **Think time is a comparison with yourself, and says so.** A hard position takes longer *and*
  goes wrong more often, so the bands cannot prove that thinking fast causes mistakes. The panel
  states that where the numbers are, rather than letting the bar chart imply otherwise.
- **The think-time figures are rates within a band, and the panel has to say so.** "Share of your
  moves in each band that the engine marks" was read, reasonably, as the share of mistakes falling
  in each band — which would add to 100, and these do not. Each band is measured against its own
  total. The bars are drawn against the worst band rather than against 100%, because at a true
  0–100% scale five rates of 2–9% are invisible slivers; the panel now names the band it is
  scaled to instead of leaving the bars to imply a scale they do not have.
- **Stats are never stored.** `computeSplit` runs over the loaded games on every render.
- **Opening matching is position-based**: `positionKey` is FEN fields 1–3 (placement, side to move,
  castling) after the opening's last move, and a game matches if it ever reaches that key within
  `MAX_OPENING_PLY` (60) half-moves. That makes transpositions count.

- **An opening is one name with several ways in.** Some lines are reached from
  everywhere: the Panov is a Caro-Kann line that arrives just as often from a Queen's
  Gambit move order, and the Catalan in this repertoire is filed under the QGD. With one
  position per opening, covering the Panov meant saving the same name five times — and
  since the tree nests by literal move prefix, those five filed themselves inside each
  other and the repertoire read `Panov › Panov › Panov`.

  So `alts` is a list of other lines on the opening itself, and `keys` is the main
  position plus each alternate's. `gameMatchesOpening` asks `keys.some`, which is the one
  chokepoint everything else funnels through — `gameMatchesNode`, the route, the scope
  rule, the dashboard breakdown and the export all came along for nothing.

  **The main line still decides the tree.** `buildOpeningTree`, `isParentLine` and
  `canNest` were not touched: an opening nests once, under the line it was saved with, and
  every other way in is a row on its own study page rather than a second node. Appearing
  under every parent it can be reached from was the alternative and is the same disease in
  a nicer coat — the name turns up four times in a dropdown you are scanning.

  `keys` is **derived by `normalizeOpening` and never stored**, so none of the 72 lines
  written before this needed touching: a line with no alternates has exactly the one key
  it always had, checked against all 1,136 games at 2,075 matches, unchanged. `NewOpeningLine`
  omits it so no writer can emit it, and `openingBody` is the writer that proves it —
  the same job `patternBody` and `studyBody` do, in the domain module rather than in
  `firestore.ts`, which is also what makes it testable without starting Firebase.

  The one thing this broke was the **server**: `/api/export` read openings with a bare
  cast and so skipped the normaliser, which was survivable while every field was stored
  and is not once one is derived. It goes through `normalizeOpening` now, like the client.

- **A game says how it arrived, and the separator carries it.** `Caro Kann › Exchange
  Variation › Panov Attack` is a game that played its way down its own chain;
  `Queen's Gambit Declined → Panov Attack` is the same destination reached by a move order
  saved for something else. One glyph, nothing added to a row with nothing to report, and
  `OpeningRoute` draws it in both places so the two cannot drift. The arrow is a **weight,
  not a hue** — every colour here already means something and a transposition is not a
  fault — and it only ever sits *between* two names, since the first step has nothing in
  front of it to have come from.

  **`matchingPath` is gone, and it was lying.** It asked `gameMatchesNode`, the *subtree*
  test, so a parent matched whenever any child did — right for counting, where a parent's
  totals have to cover its children, and flatly wrong for naming. A Panov reached through
  a Queen's Gambit was announced as `Caro Kann › Exchange Variation › Panov Attack` about
  a game that never played 1.e4 c6. `openingRoute` tests each node against its own
  positions and sorts by *when* the game got there rather than by where the node sits. It
  changed what 94 of 1,136 games say about themselves; the other 992 read character for
  character as they did.

  **`gamePositionKeys` returns a `Map` of key → first ply**, which is what makes "in the
  order it happened" expressible at all. `.has()` is identical on a `Set`, so the change
  cost nothing at the call sites that only ask that. The first ply wins on a repetition:
  you reached a position when you first stood in it, not when you wandered back through
  it on move 30.

  **`played` is about the opening's *main* line, and the first attempt got this exactly
  backwards.** Defining it as "played any of this opening's lines" meant that writing the
  Queen's Gambit route down as a Panov line made a game playing it count as having played
  the Panov — silencing the arrow, which is the one thing adding that line was for. The
  check caught it. Writing a transposition down does not stop it being one; it makes it
  one you know about.

  The scale of it, measured on the real games: **157 of 2,075 opening matches arrive by a
  move order that is not the line's own**, and every single one has a saved line it played
  first, so no route ever has to open with an arrow. `with 4.Nf3` is reached 45 times by
  transposition against 5 by its own move order — a line that is, in practice, almost
  never played the way it is written down.

- **A transposition names the line it landed in, not just its last word.** `5. c3` is a
  child of `with 4.Nf3`, and a game that plays 4.c3 and only then Nf3 lands in it without
  ever standing in its parent. The route had nothing to say about that, so it read
  `Caro Kann › Exchange Variation → 5. c3` — and the arrow was in the wrong place twice
  over: the Caro-Kann and the Exchange were played perfectly normally, and what followed
  the arrow was half a name. *Which* 5.c3? The one under 4.Nf3, which is the only part of
  the whole line that is different.

  So an arrival carries `under`: the lines it is nested under that the game never stood
  in. They are the rest of its name rather than places it went, and they are spelled out
  once — an ancestor already on the route, or already written under an earlier arrival, is
  not repeated. An arrival the game *played* into always carries none, because playing a
  line's own moves means standing in every position above it.

  **The arrow fires once per divergence, at the front of the name it landed in**:
  `Caro Kann › Exchange Variation › 4.c3 → with 4.Nf3 › 5. c3`. Carrying on down is not a
  second jump either — once the move order has parted company every deeper line on the
  chain is also one you did not play in its own order, and the route drew an arrow at each
  of them, saying "transposed" three times about one divergence. A line whose own parent is
  the step before it, with nothing unsaid in between, reads `›`. Two *unrelated*
  transpositions still get an arrow each, which is why this hangs off the chain rather than
  off a flag saying the route has gone astray.

  On the real games: 81 of 1,083 routed games carry a skipped parent and read differently,
  and the arrows fell from 164 to 98 — the 66 that went were the same divergence repeated
  further down. Exactly one game in the account diverges twice, and it still says so:
  `English Opening → Queen's Pawn Game › Queen's Gambit Declined › Three Knights Variation
  → Modern Variation › Tartakower Defense`.

- **The Arrived chips appear only once a line is picked.** "Played into" says nothing
  about every game you have ever played, so the row is hidden at `All games` — the habit
  the mistakes page's Square row already follows. It is asked of the **whole subtree**
  rather than of the one line, because that is what the slice is: a game that played the
  Caro-Kann and transposed into the Panov played its way into the Caro-Kann and only
  transposed into the Panov, and filtering on either should answer about the one you
  picked. `arrivalCounts` measures the split with every other filter in force but not
  this row's own, so a chip cannot claim a number it would not deliver.

- **The editor says what a new way in will cost, where it is written.** Two warnings,
  neither blocking: a line reaching the **main line's own position** adds nothing, and one
  whose position **another saved opening already claims** will put the same game in two
  rows of the dashboard's breakdown. That second one is the inflation the dormant
  `alsoReaches` field was written to avoid, said out loud at the point it is created
  rather than discovered later in a total that does not add up.
- **The variation tree is derived, never stored.** `buildOpeningTree` nests a saved line under the
  deepest other saved line that is a move-prefix of it, so 1.e4 c6 2.d4 d5 3.e5 files itself under
  1.e4 c6. Editing or deleting a line re-parents everything automatically.
- **Colour is part of a repertoire's identity.** The same opening saved once as White and once as
  Black is two separate trees, and `canNest` keeps a line out of a parent saved for the other
  colour — the Panov Attack saved as White will not land under a Caro-Kann saved as Black. A
  colour-agnostic parent adopts either side; a colour-specific parent never adopts an agnostic
  child, which would widen it. `openingLabel` appends "(White)" / "(Black)" so the two are
  distinguishable in the dropdown, breadcrumb and tables.

- **A colour is one word, and `both` is a lie once there are three of something.**
  `COLOR_LABEL` sits beside `SOURCE_LABEL` in `types/chess.ts` and is the only place the
  three values are spelled, because they were spelled in nine: `as White` on a filter
  chip, `As white` on a stat heading, `(as White)` on an opening's name, `White only` in
  a form, `Either` in one dropdown and `Any colour` in another. None of them wrong and
  no two the same, which is what makes a chip you press weekly stop reading as the same
  control as the heading it narrows.

  `as White` in particular is a preposition doing nothing: the row is already called
  **Colour**, so the chip says `White`. The stat blocks keep their own phrasing — *As
  White* is a sentence fragment above a figure rather than a value you pick — and that
  is the line: a label on a control is the value, a heading over a number is prose.

- **A colour is a dot, drawn once, not a bracket on every name.** `openingLabel`
  appended `(Black)` to a line's name, and a route is a chain of them — so a game read
  `English Opening (Black) › Queen's Pawn Game (Black) › Queen's Gambit Declined (Black)
  › Catalan Opening (Black)`, four brackets saying one thing, under a header that had
  already said it once beside the result.

  `ColorDot` is the fact as the thing it is. The game view has drawn that dot for as
  long as there has been a game view; it is a component now, so the route, the header
  and a pattern's opening pills cannot drift. It takes no width, which is the whole
  reason it can sit at the front of a route or inside a pill without crowding the name,
  and the word is on hover, since a black dot on a dark panel is a ring rather than
  something you can read.

  **Once, at the first step that names a side**, because every step after it is that
  side too: `canNest` will not file a Black line under a White parent, so the only thing
  a later step can add is a colour where the root had none — which is exactly what the
  rule draws. `routeSteps` lost its `label` parameter in the same move: two of its three
  callers already passed `opening.name` to get the brackets off, and the third was the
  screen the complaint came from.

  A dropdown `<option>` cannot hold a dot, and prose is prose — `openingLabel` still
  spells it out in the Opening picker and in a sentence like *Sub-variations of Caro
  Kann (Black)*. The rule is the one the colour labels already follow: a label on a
  control is the value, a heading over a number is prose, and a name in a list is a
  name with a dot beside it.

  **`both` became `any` because the Site row stopped being two things.** It was
  chess.com and lichess when the word was chosen, and an uploaded game is a third, so
  `both` had quietly become the word for "all three". `any` is the same word the Colour
  row already needed for a line saved for neither side, so the two rows now answer "no
  preference" identically. The **stored** value is untouched — `both` is still what the
  query string carries and what `matchesCriteria` reads — because renaming it would
  break every link anyone has saved for a cosmetic gain.
- **`next.config.ts` pins `@opentelemetry/api` to its CommonJS build.** firebase-admin pulls it in
  transitively and its ESM entry has extensionless relative imports the bundler cannot resolve;
  Next's own tracer imports it, so `serverExternalPackages` alone does not help. Removing the
  `turbopack.resolveAlias` floods the dev console with module-not-found errors.
- **The admin credential is format-agnostic.** `FIREBASE_ADMIN_CREDENTIALS` holds either a service
  account key or the `authorized_user` JSON from `gcloud auth application-default login`;
  `readCredential` picks `cert()` or `refreshToken()` off the `type` field. The second form exists
  because org policy can forbid service account keys outright.
- **The two providers disagree about which rating they report, and lichess is normalised at the
  door.** chess.com's archive carries the rating *after* the game; lichess reports the rating going
  *in* plus a `ratingDiff`. The provider stored lichess's raw `rating` and never read the diff, so
  every lichess rating was one game behind — a win you had just played did not show, and a figure
  could *fall* after a win, because it was reading the rating before the game that followed the
  loss before it. That is how it was found: a week's lichess classical figure went down after the
  only classical game of the week was won. `ratingAfter` in `lib/providers/lichess.ts` adds the
  diff once, at the edge, so everything downstream can keep assuming post-game rather than each
  reader knowing where the game came from. **Lichess games synced before this carry the pre-game
  number and cannot be repaired at read time — the diff was never stored — so they need a
  re-sync**, the same as the clock alignment fix.
- **A game's rating change is stored where a site says it, entered where only you know
  it, and derived where neither.** Lichess reports the exact change and `ratingAfter`
  used to add it to the rating and throw it away; it is kept as `ratingChange` now, so a
  re-sync backfills it. An uploaded game — mostly over the board — has a box in its
  Edit form, because a federation's list is not in any PGN. chess.com reports only the
  rating after, so its change is derived on read by `ratingChanges`: this game's rating
  minus the one before it in the same pool, from `withRatingsBefore`, over **all** the
  games, since the predecessor is usually outside the slice. A lichess game with no
  stored change is left out rather than derived, because what it stored was the rating
  going *in*, and the difference of two of those is the previous game's change.

  `ratingChange` is optional and **absent rather than null**: a re-paste of an upload
  merges onto the same document, and a null there would wipe the figure you typed.
  Clearing the box is a `deleteField`.

- **A rating only adds up inside its pool, so the sum appears only where the slice is
  one.** `ratingPool` asks the games themselves whether they share a site and a class,
  which is what "every control picked falls in one class" comes to and also covers the
  account with only one class. Otherwise the panel offers the presses that get there.
  **It goes as deep as the games allow: a line is a row once it holds five.**
  A line **holds** every game that reached it or anything under it — what the breakdown
  table counts, transpositions included — and `groupBySubvariation` keeps the lines
  that still hold `MIN_ROW_GAMES` once each game sits at the deepest of them it reached:
  the thinnest is dropped and its games re-filed, one line at a time, until every row
  stands. A game in a thin branch therefore falls to *another line it reached*, not only
  to its tree parent, and the games that
  stopped there. The parent is a row under its **own** name beside any child that
  stands on its own — `Caro Kann` and `Caro Kann › Advance` — so no line is a row twice
  and none reads `· other lines`. **There is no floor**: it was the branch one level
  under the selection, a row whatever was left, and it filled the table with one-game
  openings, which is the opposite of what the table is for — the lines you meet often
  and what they cost. A branch that never reaches five comes back as `few` and is one
  `Lines under 5 games each` row, so the sum still adds up; with a line picked, those
  games and the ones that stopped at it are one row named after the line. Two fixed depths were tried
  first and both were wrong: cut at the leaf it was a list of one-game rows, and cut two
  levels down the Exchange Variation read −3 over sixty games while the 4.Nf3 move
  order inside it was −52 over twenty-three. Walking up from the leaves names that line
  and folds the one-offs.

  **Two placement rules were wrong before this one, and the tests pin both.** Deepest
  line anywhere, folding a thin branch only into its tree parent, split the six 3.Nf3
  games of a QGD slice: two later wandered into Three Knights, a sibling, neither side
  reached five, and the slice folded into QGD. Deepest line *played into* fixed that and
  broke the top level: games that reached Exchange › 4.Nf3 only by transposition had
  played nothing deeper than Caro Kann, so the top level filed them there while picking
  Caro Kann filed them at 4.Nf3 — the same line, 11 games on one page and absent from
  the other. Between two lines at the same depth the one reached **later** wins, even by
  transposition: where a game ended up is the more specific fact, and the move order it
  left by could have gone many places. So the two QGD games that played 3.Nf3 and then
  reached Three Knights count as Three Knights.
  The check that settles it walks every saved line and asserts that the rows under it
  are the same at the top level as with it picked: 145 lines, both pools, no mismatch.

  **A game is placed by the line it ended in, not by the move order that got it there.**
  The second version keyed rows by route, which split one Catalan sub-variation into an
  English row and a Queen's Gambit row; by tree path they are one row until the
  selection is the line just above the point where they part. How many came in by
  transposition is a count on the row. (The first version keyed by destination *and*
  drew the destination's saved parents, which filed nineteen 1.e4 c6 2.Nf3 games under
  the Exchange Variation's move order — the count on the row is what that should have
  said.)

- **The breakdown table is results, and the move they were decided on.** It carried an Elo column per pool, a median
  think and blunders per game, and at nine-plus columns it needed a sideways scroll at half a
  monitor. Rating by sub-variation answers the Elo question; the clock and mistakes pages
  answer the other two.

- **The Control row is two widths of one question.** A class chip stands for every
  control rated in it — read off the games by majority, since the two sites file clocks
  by different formulas — and lights half-way when only some are on; the controls stay
  beside it, because 10+0 and 15+10 are both rapid and play nothing alike. A class with
  one control is one chip. Nothing about it is stored: the query string still holds
  controls, so a class is exactly the set it stands for, and an old link still reads.

- **The filter panel says what the slice is before you open it.** It grew to eleven
  rows of equal weight; the five used on every visit stay out and the rest are under
  **More**, which is forced open while any of them is set so nothing narrowing the slice
  can be out of sight. The heading is a removable pill per filter — it said `· narrowed`,
  which tells you something is on and not what — and the full-width link to the mistakes
  page became an action on the Results panel.

- **Stored ratings are POST-game, on both providers.** `userRating` / `opponentRating` already
  include the result of that very game, so bucketing by rating difference sorts wins into
  "weaker opponent" and losses into "stronger opponent" by construction — it produced a completely
  inverted result before this was caught. `withRatingsBefore` in `lib/ratings.ts` rebuilds the
  pre-game numbers: yours is the previous game's post rating in the same pool, the opponent's is
  theirs with this game's move undone by the pool's median step. Pools are keyed by
  `source + timeClass`, since a site keeps one rating per class, not per clock. It is derived at
  read time rather than stored, because syncs arrive newest-first and a game's predecessor often
  lands in a later sync.
- **The token check is `lib/api-auth.ts`, and the export is its only caller.** It checks
  tokens against Google's `accounts:lookup` rather than firebase-admin, for the loading
  reason under the engine note above. The export also asks that the uid is in `ADMIN_IDS`:
  one call reads every game of an account, so signing in is not enough to make it.
- **The export authenticates as you and returns your data.** It was a shared `EXPORT_API_KEY` plus
  an `EXPORT_UID` naming whose data to hand over: two things to configure, one secret that could
  leak everything, and a design that could only ever serve one person. Now it takes the Firebase ID
  token the browser already holds and reads the tree belonging to that uid. It still needs the
  Admin SDK, because the route runs outside any session and Firestore rules scope every document
  to its owner — the uid from the token is what makes using it safe.
- **One `Panel` shape, and it is the only one.** The dashboard grew a section at a time and
  ended up with three heading styles, two paddings and four of its nine panels in no box at all —
  each defensible alone and incoherent together. `Panel` in `components/Section.tsx` owns the box,
  the heading, the fold control and the body, so a new panel cannot invent a fourth style. `meta`
  is the figure belonging to the panel as a whole and stays visible while it is folded, because
  that is usually the line you folded it down to; `actions` holds the controls that act on it.
  The two wide tables sit flush in the body with `-mx-5` rather than keeping their own border —
  a bordered box inside a bordered box reads as a mistake.
- **Sync lives where you notice games are missing.** It was on the profile page, which
  meant leaving the dashboard, syncing and coming back — for the thing you do most often.
  It is now the first panel on the dashboard, folded, because it is a control you reach for
  rather than something to read; the line it folds down to is the one question you have
  about it, which is when it last ran. It opens itself when there are no games at all,
  since then it is the only thing on the page worth doing. Pasting a PGN stays on the
  profile page: an upload is a game you brought in to study, not your record, and it is not
  something you do weekly.
- **A form control is drawn by a shared piece, never by its own class string.** Twenty-five
  files each spelled the same text-box classes and forty buttons spelled the same white
  button nine slightly different ways, which only stayed alike by luck. So: `ui.ts` holds
  the field looks (`INPUT`, `INPUT_TIGHT`, `INPUT_SM`, `TEXTAREA`); `Button` is the one
  primary button, two sizes, with `busy` for `Saving…`; `Label` and `Caption` are the two
  kinds of field heading; `ConfirmDelete` is the delete that asks once inline, holding its
  own flag; `UnsavedDot` and `SaveOne` are the amber dot and the small Save for one piece
  of a larger document; `DraftBanner` is the line a page shows when it opened on work the
  device had not saved; and `Modal` is the native `<dialog>` that follows an `open` prop.
  A new screen reaches for these, and a change to how any of them looks is one file.

- **Every dashboard panel folds, and stays folded.** The page is long and most visits are about
  one thing, so each panel carries the same `+`/`−` a review entry has. One difference decides the
  implementation: a review is a form you fill once, while the dashboard is a page you open daily,
  so the state outlives the visit. It lives in localStorage under one key, read through
  `useSyncExternalStore` with a server snapshot of the panel's own default — the same reasoning as
  the engine mode toggle, and the reason it is not a `useState` set from an effect, which would
  flash and trip `set-state-in-effect`. The key holds `id → folded` rather than a list of the
  folded ids: a list can only say "folded", so it could not express a panel that starts folded and
  has been opened, which is what Sync needs. The old array is converted on read, the same habit as
  every other stored shape here. `useFolded` is a hook and a button rather than a wrapper component
  because every panel already owns its box and heading; a wrapper would have had to duplicate
  those or strip them out of five files. A folded panel keeps its heading and whatever figure
  reads at a glance — the clock keeps "40 of 40 games have move times" — and drops the prose
  explaining a table that is no longer there. A panel with nothing in it, like the engine readings
  before anything is analysed, has no control at all: there is nothing to fold.
- **A plan day and a game meet on the date the game was *played*, and neither stores the other.**
  A day knows which date it is; a game knows when it was played. So the games that answer "play
  two rapid games" turn up under the day that asked for them — nothing to link, nothing to keep in
  step when a plan is edited, and no way for the two to disagree. Matching on when the *review*
  was written was wrong in a way that only shows in use: a game played on Monday evening and taken
  apart on Tuesday morning would file itself under Tuesday, away from the task it answers.
  Reviewing a game later does not move it; the day shows every game played and marks which have
  been reviewed. The same habit as the variation tree and the pre-game ratings.
- **The rating history is derived and then stored, which almost nothing else here is.** Every
  other figure is computed on read, but this one has to outlive the games it came from: the app
  holds the last N games you synced, so once older games age out, the only record that you were
  1550 in March is this. `closingRatings` takes the rating after the last game of each chess day
  per pool — the 6am rule again, so a session past midnight closes the day it started in — and
  `saveGames` rebuilds and merges it on every write, so no caller can forget. A rebuild only ever
  *adds*: merging from games that no longer include March must not erase March.
- **Stored per year, not per day.** A document per day would be a read per day on the dashboard,
  which is the cost model this whole app is built around avoiding; one document for all time would
  eventually meet Firestore's 1MB ceiling. A year is a few thousand small entries and one read.
- **Only days you played are written, and the rest carry forward.** A rating does not change on a
  day you did not play, so writing it again would be the same number on a thousand rows. `ratingOn`
  carries the last close forward, and `seriesInRange` puts a point on *every* day in the window
  rather than only the days with games — a gap drawn as a straight line between two distant games
  reads as volatility that never happened, where a flat stretch is the truth.
- **Three pools, named pairs, because a rating only means something against its own.** A site
  keeps one rating per time class, so `TRACKED_POOLS` holds `chesscom:rapid`, `chesscom:blitz` and
  `lichess:classical` rather than one number, plus `upload:classical` for OTB games that name
  no rating list (a game with no clock counts as classical). Engine games
  are left out. A plan follows all of them unless `pools` on it names which; the chips on
  its Rating panel set that, saved with the plan.
- **A plan and each of its weeks are measured the same way, start against now.** The
  start is your close the day before the first day; the end stops at the stretch's own last
  day once that day is behind you, because a week that ran in March answers for March and
  not for everything played since. While it is still running the end is simply today. Both
  ends are read from the history rather than the clock — `ratingOn` carries the last close
  forward, so asking for today and asking for the history's own end give the same number,
  and using the history keeps `Date.now()` out of a render. `ratingWindow` picks the two
  days and `planRatingWindow` / `weekRatingWindow` are the two spans it is asked for; one
  table renders both, because a week answering the question differently from the plan above
  it is the kind of inconsistency you have to stop and work out. It also makes the weeks
  join up: a finished week's end is the close the next week reads as its start, so the
  plan's whole movement is the sum of theirs.
- **A week still ahead of you shows no rating at all.** Read from the history alone it would
  show today's number at both ends and a change of zero — true, and reading as a measurement
  of something that has not happened. The plan page already works out which week today falls
  in, so the card is given that rather than reaching for the clock itself.
- **A plan week reads its rating; it does not keep one.** It used to be stored on the week and
  filled by a button, which meant a figure that could be out of date and a button that had to be
  remembered — both unnecessary once the history exists. It also showed only the figure going in
  and what the *previous* week had done, so every week reported its neighbour's result.
- **One pool at a time, full height.** Three stacked strips of 48 pixels each was three charts
  too small to read, and stacking them invited the question of whether the heights compared, which
  they cannot — rapid at 1690 and blitz at 1244 share no scale. Chips switch pools, the chart gets
  the whole panel, and the axis labels and the figure in the header belong to whichever is showing.
- **The rating chart follows the date window and the site, and nothing else.** There is no such
  thing as your rating "in the Caro-Kann as Black", so the opening, colour and tag filters do not
  touch it. It ends on the last day the history knows rather than on today, which keeps `Date.now`
  out of render — the purity rule catches that — and is the honest end of the data.
- **A date range keeps its year when the ends differ.** Without it a three-year span renders as
  "7 Oct – 3 Oct", which reads as four days backwards; that is exactly what the rating panel
  showed. `formatRange` adds both years when they differ and stays short inside one year.
- **The numbers the analysis is a judgement about are set per account.** Every one of
  them — the level band, the winning cut, how few moves make a position sharp, the
  mistake and blunder thresholds, how many candidates to ask for — began as a constant in
  the file that used it, and every one of them moved at least once, each time as a code
  change for a matter of taste. They live on the user document now, in `lib/settings.ts`,
  and the screen that sets them is the screen that shows what they produce: the bands as
  they will fall, and the table of what every pair is called. Nothing is re-analysed when
  one changes, because the marks and the verdicts are derived as the games are read.
  `normalizeSettings` keeps the pairs in order — a level band wider than the winning one
  would make `better` an empty band.

- **Each number is a row, and the paragraph under it is the shape it comes out as.** It
  was five boxes in one grid, each with a sentence underneath explaining what it did —
  which is the thing this codebase has a rule against, and the rule's own test says why:
  text earns its place only if it says something the control cannot. Here the control
  could say it, and already *was*, somewhere else on the same screen. `level` and
  `winning` are the band strip, which was drawn below all five boxes; `narrow` and
  `lines` are the three breadth buckets, which were spelled out in a column heading of
  the table at the very bottom. Reading either meant holding a number in your head while
  you looked somewhere else for what it did.

  So: three groups — **the bands**, **what gets marked**, **the second pass** — each a
  couple of numbers with the picture directly under them. `Field` is three cells of the
  group's own grid rather than a self-contained box, the same reason `FilterRow` is a
  row of the filter panel's grid, so the labels, the boxes and the readings line up down
  the whole panel. The reading (`± 1 pawn`) went from the smallest grey thing on the row
  to the same size as the label, because it is the half of the row you are actually
  reading; the sentence became the label's `title`.

  **The range comes off `SETTING_RANGE` rather than the call site.** There is one table
  of what each of these may be, and five call sites repeating two numbers out of it are
  five chances to disagree with it.

  `breadthSpan` exists for the same reason the strip does: the heading at the bottom of
  the page and the strip under the boxes were two copies of how `narrow` and `lines` cut
  the search into three, and now they are one function read twice.

- **Every cell of the transition table is the account's to grade, and the table is
  where you grade it.** What a fall costs was the last judgement in the analysis that
  was still a constant, and it is as much a matter of taste as any of the numbers above
  it: whether letting a won game become merely better is a slip or a mistake is not a
  fact about chess, it is what you want to be shown. It grades **the engine's candidates
  too** — one function grades the move you played and the moves you did not — so raising
  a cell above an inaccuracy means a candidate landing there stops counting as having
  held, and the breadth of every marked move is re-read under the stricter rule. Nothing
  is re-analysed for any of it.

  It began as one switch, `winningSlip`, for the one cell anyone had argued about out
  loud. That was the wrong shape twice over: the rest of the table is exactly as
  disputable, and a switch per disputed cell is a settings field per argument — fifteen
  rows of chips in the group above, each a long way from the row it decides.

  **So the table is the control.** It was already the one place every fall is written
  down with what it counts as, and it is the only place that can show a choice in the
  company of the fifteen others it is being weighed against. The screen that explains
  the rule was already rendering the rule; now it sets it, which is the same principle
  one step on. Fifteen rows of three chips would be forty-five buttons in a table meant
  to be read, so it is one picker per row, drawn as the badge it replaced until you are
  on it — the table is read far more often than it is changed. **Save moved below the
  table** when the table became a control, because a form's button belongs after the
  last thing it commits.

- **A row has a key, and only the disagreements are stored.** `fallKey` is `from>to`,
  the row's own name — the same split as a tag's id against its name, and for the same
  reason: reword a descriptor, re-colour a badge or move the row up the table and what
  you decided about it is still about it. `to` is written best landing first, so the
  last entry is the deepest the row covers, which is both the landing the screen draws
  and what the row is really about; a check asserts that ordering, because a row written
  the other way round would key itself to a cell nobody can see.

  `grades` holds only the cells you grade differently. The table is the app's own
  opinion and it has moved before — an account holding all twenty-one rows would be a
  frozen copy of an argument it never joined — so an empty list means "whatever the
  table says". `withGrade` is where that lives: setting a row back to its own answer
  **removes** the entry rather than writing it, which is why pressing the value a row
  already has is not a no-op on disk.

  It is a **list and not a map**, because a `merge` write replaces an array and merges a
  map — a map would keep handing back the override you had just cleared. The same reason
  the tag vocabulary is a list.

- **`winningSlip` is read forward, and the gate is whether a list exists at all.** The
  habit every stored shape here follows, with one trap that only shows on the second
  save. Asking "does `grades` mention this fall" gets the wrong answer on the one case
  that matters: an empty list is an account that absorbed the old field and then took
  the override *off*, and reading the old field forward there puts the cleared cell back
  on every read, for ever. So a document carrying a list is read by the list alone, and
  only a document with no list at all has anything to say. It is also cleared with
  `deleteField` on write, the `main` trap one level down — a merge leaves a field nobody
  writes any more sitting in the document.

- **Splitting that row is what put the missing one on the screen.** `winning` was one
  row covering `['winning', 'better']`, so the table listed `better → better` and
  `level → level` and had nothing for `winning → winning` — the only band with no row
  for staying in it. That was not the row's doing but the screen's: `landings` filtered
  `to !== 'winning'`, a second rule doing the real one's job badly. The real rule is
  that a marked move never leaves you better off than you were, and `winning → winning`
  is not above where it started. One `to` per row now, and the filter is the one rule.
  It also gave the two falls their own keys, without which neither could be graded on
  its own.
- **The settings are a module value, set when the account's games are read.** Every pure
  function takes them as an argument defaulting to `settings()`, the same shape as the
  engine mode toggle. `getGames` awaits them before it normalises, because a mark derived
  from the defaults and then shown under your own bands would be two answers to one
  question. It costs one document read, shared with the profile.
- **The screen explains itself, or the screen is wrong.** Every field had a hint, every panel a
  paragraph, every tag group a gloss — each one reasonable alone and together an essay wrapped
  round a tool. The rule now: text earns its place only if it says something the control cannot,
  and cannot be moved into a label, a placeholder or a tooltip. So the review form is four
  questions and nothing else; the tag groups are their own names; `×5` is taught by the default
  value using it rather than by a sentence about it; and the two facts that genuinely stop a wrong
  reading — that a chess day runs 6am to 6am, and that think-time bands each have their own
  denominator — are tooltips on the headings they belong to. If something still seems to need a
  paragraph, that is a signal about the control, not a licence to write one.
- **A chess day runs 6am to 6am.** A game at one in the morning belongs to the evening it came
  out of, not to the day that has just started, so a late session counts against the day you sat
  down to play — which is the day the plan asked you to. `chessDayKey` files a game, and
  `todayPosition` uses the same boundary, so before six you are still on yesterday's day of the
  plan. It steps back a calendar day rather than subtracting six hours of milliseconds, for the
  same reason `dateAt` counts on the calendar. The plan's own dates are untouched: `dayKey` still
  answers which calendar day a plan day is.
- **A day's games are the dashboard's own rows.** `GameRow` draws them — the clock
  badge, the opening route, what the game did to your rating, the engine's marks — so a
  game reads the same under a plan day as in the game list. The plan page hands the
  day a `gameRow` render function, because the row needs the opening tree and the
  rating changes and those are the page's to load; the route is worked out per drawn
  game, which is the open days' handful.
- **Plan days are counted on the calendar, not in milliseconds.** `startDate + index * DAY_MS` is
  wrong twice a year: a day is 23 or 25 hours across a clock change, so adding fixed milliseconds
  lands an hour short and every later day reads as the one before it at 23:00. A plan running
  through 5 April 2026 showed two day fours and no day five. `dayDate` uses
  `new Date(y, m, d + index)`, which normalises month ends, year ends and clock changes alike, and
  `todayIndex` compares day keys for the same reason. The test finds the timezone's own boundaries
  at runtime rather than hardcoding a date, because a fixed-offset machine passes a broken
  implementation without noticing.
- **Dates in a plan are spelled out, never `toLocaleDateString`.** The locale version renders
  `04/10/2026` on the server and `10/4/2026` in the browser, which React reports as a hydration
  mismatch; `formatDay` writes "Mon 28 Sep" the same way everywhere, and spelling the month also
  removes the question of which number is which. (`GameRow` still uses the locale version and is
  the one place left that could trip on this — it only renders after a client-side read, so the
  server never emits those rows.)
- **One week says what every week asks for, and no day stores it until it is touched.**
  A plan is the same handful of tasks on most days — two rapid games on a Monday, a
  chapter on a Tuesday — and typing them into eighty-four days is why a plan does not get
  written down. `template` on the plan is one list per **position in a week**, and every
  day draws its tasks from the entry at its own index.

  By position rather than by calendar weekday, because a plan's weeks are consecutive
  seven-day blocks from `startDate`, so position 0 is always the same weekday and the
  position is what the plan's shape is already counted in. The editor reads the weekday
  off `startDate` and prints `MON`, which is how you think about it without the data
  having to know.

  **One rule carries the whole thing: a day with no tasks of its own inherits.** No flag,
  no tombstones, nothing stored to say which of the two a day is — so the screen and the
  document cannot get into a state where they disagree about whether a day has been
  filled in. The honest consequence is that clearing the last task off a real day puts
  the template back, and that is right far more often than it is wrong: a day you have
  emptied is a day you have nothing to say about, which is what an untouched day is.

  **A day becomes real by being edited, and there is no separate step for it.**
  `PlanWeekCard` hands the card `resolveDay(day, template)` and applies whatever comes
  back *to that same resolved day* — so the first thing you say about a Monday writes the
  Monday, the template's other tasks included, and every control the card already had
  goes on working on an ordinary day. Nothing in `PlanDayCard` knows about any of it
  except the word `template` in the header, which is the one thing the controls cannot
  say, since they behave identically either way.

  **`moveTask` resolves both ends**, because the rows the pointer was aimed at are the
  ones the screen drew. Unresolved, dragging out of an inheriting day finds no task at
  that index and dragging into one appends to an empty list, dropping everything the
  template was putting there.

  The template editor is deliberately thinner than a day: a text box, how many there are,
  and a way to remove one. No tick, no stepper, no note, no grip — a template says what
  to do, and drawing a day's row here would offer four controls that cannot answer
  anything. It is folded by default and sits **above** the weeks, because it is what they
  are made of: the thing you set up once, before there is anything to tick.

  **A new plan is a template and nothing else.** The creation form used to take one list
  of tasks and copy it onto every day of every week — which is precisely what the
  template replaced, and a plan built that way arrived with all eighty-four days already
  written, nothing inheriting and the template with nothing left to do. It sets the
  template up instead, so a new plan starts in the state a plan should start in: the week
  says what to do and not one day has been said anything about.

  `TemplateEditor` is **one component used at both moments**, by the form and by the
  plan's own card, because they are the same job before and after the plan exists — two
  copies would be two places for the `×5` rule and the JSON shape to drift. It is also
  what puts the JSON box in the form, so a week can be pasted in before there is a plan
  to paste it into.

  The weekday labels follow whatever start date is in force rather than being fixed:
  the template is by *position*, and position 0 is only reliably the same weekday
  because the weeks are consecutive seven-day blocks from `startDate` — so a plan
  starting on a Wednesday has to be set up against its own Wednesday.

  `templateFrom` returns **nothing** on a templated plan, so `+ Add a week` adds seven
  empty days. Copying the last week's tasks in would materialise all seven days of a
  week nobody has reached yet, and the template would stop reaching them. A plan with no
  template keeps the old answer and behaves exactly as it did.

  `normalizeTemplate` pads a short one to seven and **drops an empty one entirely**, so a
  plan with nothing in its template has no field — which is what lets days stop
  inheriting the moment the last task goes, and what keeps `planBody` from writing seven
  empty entries.

- **A plan can have more than one kind of week, and can be read in sprints.** A plan
  run as sprints — three normal weeks and a review week — had to write every day of each
  review week by hand, and nothing on the page told the two kinds apart. So
  `weekTemplates` holds other named templates, each with a colour off the study tags'
  palette, and a week names the one it follows in `template`; absent is the plan's own
  `template`, now labelled **Normal week**. `templateFor(plan, day, week)` is the one
  lookup, so a day, a drag and the inheriting rule all read the week's own kind. A kind
  that is removed leaves its weeks naming it, and `weekTemplateOf` reads them as normal
  weeks — removing one costs no write to the weeks.

  `sprintWeeks` groups the weeks under **Sprint N** headings with the sprint's dates and
  progress; it is a number and not a list, because a sprint here is a fixed length and a
  list would be a second description of where weeks sit. The kinds and the sprint length
  are written with the template card's Save, `planWithTemplate`; which kind a week
  follows is a change to the plan's shape and goes with Save changes. A week's kind is
  drawn as a colour bar on its edge and a picker beside its dates.

- **Firestore refuses an array directly inside an array, and this shipped as one.** The
  template was `PlanTask[][]`, the obvious shape and an unstorable one: the first save
  that carried a template failed with *"Nested arrays are not supported"* and took the
  **whole document** with it, so nothing on the page could be saved while a template was
  in it. Each day is an object now — `PlanTemplateDay`, which is `{ tasks }`, the shape
  a week already uses for a day.

  Two things made it worse than a one-line fix, and both are the general lesson rather
  than this field's.

  **A draft on the device holds whatever shape the screen was using when it was
  written.** `normalizeTemplate` therefore reads the bare list as well, which is the
  habit every stored shape here follows — and here it is what keeps a week somebody had
  just typed out from being thrown away by the fix for it.

  **The restored draft was not going through the normaliser at all.** The page did
  `setPlan({ ...found, ...draft.plan })`, trusting a device copy in a way it trusts
  nothing off the server, so a draft in the old shape would have read as *no template*
  and the next save would have quietly written the week away. It goes through
  `normalizePlan` now, which is what it should always have done: a draft is a stored
  shape.

  A check asserts the thing that actually failed, rather than the symptom — it walks
  `planBody` looking for an array whose parent is an array, and confirms the old shape
  is exactly what it catches.

- **The template saves by itself, and travels as JSON.** Two halves of the same point:
  it is what you set up *before* there is anything to tick, so it must not be hostage to
  the days.

  `planWithTemplate` is the day's own bargain one level up — the server's copy with one
  field put into it, so every other edit on the device stays a draft — and the card
  carries the same amber dot and Save a day does.

  The JSON is **seven lists of plain lines**, with the `×5` suffix `parseTaskLine`
  already understands, so the exported shape is the shape you would type into the form
  that creates a plan and a week can be written by hand without knowing anything about
  `target`. One box for both directions, seeded when it is opened rather than bound to
  the template, because a box that rewrote itself as you typed could not be edited. An
  import **replaces** the week — the only rule statable in one line, and the only one
  where pasting the same thing twice does the same thing once — and a paste that is not
  JSON, or carries no `template` array, is refused rather than imported as nothing,
  since importing an empty week looks exactly like importing nothing.

- **A task can be marked as not done, which is a thing you say rather than one left
  unsaid.** An untouched task and an evening that disappeared read identically — both
  `0 of 2` — so there was no way to record the second. `missed` is the mark, drawn in red
  on the box and the text, and ticking the task clears it because a task cannot be both
  finished and skipped.

  It is also **what makes a template day real**: saying "I did not do this" is as much a
  thing to say about a Monday as having done it, and the day is written either way. That
  is the half the feature needed — without it the only way to commit a day you skipped
  would be to tick something that did not happen.

  It still counts against the day's progress, because it was still asked for, and
  `blankTask` drops it where `done` is reset: a week copied from the template starts with
  nothing said about it.

  **A day you have said everything about folds on arrival**, which is `isDaySettled` and
  not `isDayComplete`. The two answer different questions and the distinction is the
  whole point of having both: a Tuesday where you did three things and deliberately
  skipped the fourth will never read `7/7`, so under completeness it stayed open for
  ever — sitting among the days still asking something of you when it was the one day
  that was not. Progress goes on meaning how much of the plan you did; the fold asks
  whether there is anything left to write down. Decided once in a lazy initialiser, like
  every other fold here, or the card would close under your hand as you marked the last
  task.

- **A plan is weeks of days, and the weeks are the unit you work in.** One plan covers months —
  "ChessGoals Yusupov Intermediate" is a dozen weeks — so a flat list of days is a page you scroll
  past rather than read. Weeks fold, the one holding today opens on arrival, and `+ Add a week`
  copies whatever the last week asks for. Dates are still counted straight through: day one is
  `startDate` and `dayOffset` walks the weeks before it, so nothing stores a date and no two days
  can disagree about which one they are.
- **A task can be picked up and put down somewhere else.** A plan is written before it
  is run and then survives contact with the week: an evening disappears, a chapter takes
  two days instead of one, and the fix was retyping the task on the day you actually did
  it and deleting it from the day you did not. So the row has a grip, and what it drags
  is the task itself — its text, how many there are and how many of them are done, because
  that is what a task is. Three of five puzzles moved to Thursday is three of five on
  Thursday, and the plan's own total cannot change, which is the check worth having.

  **A gap is an insertion point read off the list as it is drawn**, not a destination
  slot, and the two differ by one the moment the task comes out of the same day. Dragging
  the first task into the gap below the second is `to.index === 2` against a `from.index`
  of 0: insert at 2 in the shortened list and it lands back where it started. `moveTask`
  decrements for it, and that is the reorder bug every list makes once.

  The two gaps either side of a task are where it already is, so neither is a move.
  `wouldMoveTask` says so, and it is the plan's rule rather than the drag's **because
  both need it**: the drop answers such a press with the plan it was given, and the page
  draws no line for it. A line promising a move that will not happen is worse than no
  line. It is the cheap half — a gap past the end of a day is also not a move when the
  task is already last, and only `moveTask` has the day to clamp against.

- **It is pointer events, not HTML5 drag and drop.** This is the page you tick off on a
  phone, and `dragstart` never fires for a finger. One code path covers a mouse, a finger
  and a pen, at the price of drawing the feedback ourselves — and `touch-action: none` on
  the grip, without which the browser claims the gesture as a scroll before the second
  move arrives.

  **The grip exists because the row cannot be the handle**: the middle of it is a text
  field, and dragging from a text field is selecting text. It is drawn as six circles in
  their own `viewBox` rather than set as `⠿`, the board's own lesson about glyphs — a
  character renders differently per font and can render as nothing at all, and an empty
  box on the one control you are looking for is worse than anywhere else. It is a real
  button in the tab order, so it answers ↑ and ↓ as well, which is the whole feature for
  anyone without a pointer. After a key move it **focuses the row the task went to**:
  rows are keyed by position, so the elements stay put and only their contents change,
  and without that a second press would move whichever task had slid into the old slot —
  `moveExercise`'s index-captured-by-the-render trap in another costume.

  **The drop target is read off the DOM at the pointer** — `elementFromPoint` finds the
  day card and the rows inside it say where their own gaps are — rather than from a
  registry of rectangles. A registry would be a second description of where things are,
  and the first one moves whenever a day folds, a note grows a line or the list scrolls
  under a still finger. The whole card takes a drop, not just its task list: over the
  games below the tasks the forgiving answer is also the right one.

  **A folded day is somewhere to put a task**, which is what `data-plan-tasks` on the card
  is for: with no rows to measure against, a drop appends, and the only thing that knows
  how many are already there is the card. It matters because most days are folded — on a
  phone, all of them — so without it a task could only be moved to a day you had opened
  first. A folded *week* draws no days at all, which is the honest limit of a gesture that
  has to point at something.

  **The pointer's position never enters state.** A drag is forty moves a second and this
  page draws a week of day cards with their games under them, so a render per move would
  be exactly that. The only thing that follows the pointer is one floating label, and its
  transform is written by hand on a frame; state changes when the *answer* changes, which
  gap the task would land in, and not before. The label is found by attribute like
  everything else here rather than handed over as a ref — which also keeps a ref out of
  the controller, and so out of a render that reads it.

  **The insertion line is drawn inside the row, absolutely placed**, so nothing moves. A
  marker inserted *between* rows pushes everything below it down as the pointer crosses
  each boundary — which changes the very rectangles the target is measured from, and
  leaves the line flickering between two gaps.

  **Dragging to a day off the screen is the normal case, so it scrolls.** An open week is
  seven day cards and the one you want is usually below the fold. The thing that scrolls
  is **not the window**: `PageShell` puts the page in a full-height column with its own
  `overflow-y-auto`, so `window.scrollBy` does nothing at all. It is found by walking up
  from the grip rather than named, so the drag does not have to know the shell it is in.

  Escape and `pointercancel` throw the drag away, and every listener a drag adds goes on
  one `AbortController`, so ending it is a single call rather than four removals that have
  to match four identities.

- **A task is a count, not a tick.** Most of what a plan asks for comes in quantities — five
  puzzles, two rapid games — and three of five is neither done nor not done. `target: 1` is an
  ordinary checkbox and is what a task without a count becomes, so the common case keeps its
  single click and the stepper only appears where there is something to step. The box completes
  or clears the whole task; the stepper moves one at a time. Progress counts the *things*, so a
  day of "5 puzzles" and "1 game" reads 3/6 — counting lines instead would leave a day looking
  untouched until a whole task was finished. A template line ending `×5` sets the count, which is
  why the count has to be at the end: "play 2 rapid 15+10 games" keeps its numbers.

- **A task can also say how it went, which a count cannot.** "Solve the chapter test" is
  ticked the same whether you scored 6 or 22, and the figure is the whole reason you did
  it. The day's own note is the wrong home for it: a day holds several tasks and the score
  belongs to one of them. So `note` is an optional field on the task.

  **It is the day's own box, one level in.** It started as a single line, on the
  reasoning that a task's note is a figure where the day's is the paragraph — a
  distinction the writing does not have. What you want to say about the chapter test you
  just failed is as long as what you want to say about the evening, and a one-line field
  quietly asks you not to say it. Same control, same `resize-y`; it opens at one row
  rather than the day's two, which is the only part of that distinction worth keeping,
  since several can be open on one card and the day has exactly one.

  **It belongs to this day's instance, not to the task the plan states**, so `blankTask`
  drops it exactly where `done` is reset: `templateFrom` and `buildWeek`. A score from
  March sitting on an untouched day in April is worse than no score at all. It *does*
  travel when a task is dragged to another day, for the same reason — it is the task's.

  `withTaskNote` is the only writer, and it **deletes rather than assigns an empty
  string**. Two things need that. Firestore rejects a whole document over one `undefined`
  and `planBody` writes `plan.weeks` straight through; and `dayChanged` compares the
  working copy against the server's by value, so a writer that stripped empties while the
  screen kept them would leave a day reading as unsaved for ever — the shape of trap the
  exercise sheet found when `dirty` became derived.

  The field is revealed by a ✎ beside the ✕, drawn like it and for the same reason: it is
  something you do to the row occasionally. Whether it starts open is decided **once**, in
  a lazy initialiser, or it would vanish under your hands as you cleared the last
  character — the rule a finished week and the review form's tag picker both already
  follow.
- **A list on the studies pages is reordered by dragging, the way a playlist is.** The
  tag vocabulary, a study's sections and the lines inside a section each had ↑ ↓ buttons,
  which is one press per place — walking a section from the bottom of a study to the top
  was a press per section in between. `useReorder` is one hook for all three and
  `DragHandle` the one handle, three lines drawn rather than typed as `≡`.

  **The other entries move out of the way while you hold it**, rather than a line marking
  where the drop would land: the list is drawn in the preview order, so what you see when
  you let go is what you get. That order is preview state only; the list is written once,
  on the drop, and Escape leaves nothing behind. The held entry follows the pointer by a
  transform written straight onto its element, the plan drag's rule — state changes when
  the order would, not forty times a second.

  **Entries are found by attribute scoped to a `useId` group**, because these lists nest:
  the lines inside a section are inside an entry of the section list, and a query for
  "the entries" without the group would hand each list the other's. It is pointer events
  for the plan page's reason — `dragstart` never fires for a finger — and the handle is a
  button that answers ↑ and ↓, which keeps the old buttons' one virtue.

  The plan's task drag is **not** on this hook and should not be: it carries a task
  between lists, folded days included, which a list reordering itself has no idea of.

- **Every plan edit is a function of the current value, at every level.** The page, the week, the
  day and the task all take an updater rather than a finished object. This was got wrong twice and
  each time the symptom was the same: handlers in one React batch all read from the same rendered
  snapshot, so the last won. Three quick ticks landed as one, and after that was fixed at the day
  level, three clicks on a `+` still moved a count from 0 to 1 because the row was computing
  `task.done + 1` from its own stale prop. The page's own `save` is now a plain
  `setPlan(current => update(current))`: React applies queued updaters in order against the latest
  state, which is the composition it needs. It used to carry a ref holding the newest plan, and the
  only thing that ever needed the new value *synchronously* was the Firestore write on every edit —
  so when that went, the ref went with it. Checked on the real cards: three clicks dispatched in one
  synchronous burst move a count from 0 to 3.
- **Plans come from the server, and they are the one collection that does.** Everything
  else here is cache-first because Firestore bills per document and the games collection
  is a thousand of them. A plan is the opposite on both counts: there are one or two, and
  it is the thing you tick off on a phone during the day and open on a laptop in the
  evening. Cache-first meant the laptop showed what the laptop last saw — four blitz games
  ticked off on the phone, an empty day on the desktop — because a write from another
  device never reaches this one's cache, and the plan page has no Refresh button to force
  one. Two billed reads a visit is the right price for a page that is wrong without them.
  `getPlans` defaults `fresh` rather than leaving it to callers, so it cannot be forgotten
  at a new call site.
- **A draft only outranks the server until the server moves past it.** The device's
  unsaved work is newer than Firestore by definition — it exists *because* it was not
  saved — which is why it is restored rather than offered. That stops being true the
  moment another device saves: then the draft is not newer work, it is work already moved
  past, and restoring it would quietly undo whatever the phone did. `updatedAt` is stamped
  by `updatePlan` itself, not carried in `planBody`, so a save can neither forget it nor
  round-trip a stale one — and the comparison is `draft.editedAt < plan.updatedAt`. A plan
  written before the field existed has none and falls back to the draft winning, which is
  the safer way to be wrong: a visible banner offering Discard beats silently dropping
  work nobody can get back.
- **A day saves on its own, and that needs a baseline.** A plan is filled in a day at a
  time, over weeks, on whichever device is to hand — so being made to commit all
  eighty-four to keep the evening you have just written up is the wrong unit. You either
  save work you were still in the middle of, or leave the finished day at the mercy of
  the device. The sheet of exercises already made this trade; this is the same one, and
  `stored` was already the thing it needs: the plan as Firestore last confirmed it.

  The whole document still goes over the wire — a plan is one document and a day is an
  entry two arrays deep, so there is nothing smaller to write. What makes it *partial* is
  what is in it: `planWithDay` takes the **server's own copy** and puts this one day into
  it, so every other edit on the device stays a draft.

  **The plan's shape is the plan's**, taken from the baseline and left alone: how many
  weeks, how many days, what they are called, what the plan is called. Changing any of
  that is a change to the plan rather than to a day and belongs to Save changes — the
  sheet's rule about ordering, one level up.

  **A day in a week the server has never seen is unsaved but not savable**, and that is
  where this stops short of the sheet, which inserts an exercise it has never seen. An
  exercise is a leaf, so inserting it commits only itself; a week is seven days, and
  inserting one would commit six nobody pressed. So the dot shows, the button says why it
  cannot, and one press of Save changes puts the week on the server — after which its
  days save on their own like any other.

  **A task dragged between two days leaves both of them asking**, which is the one thing
  a per-day save cannot do by itself: saving only the day the task arrived in would put
  it on the server twice. `dayChanged` is derived against the baseline, so the day it
  left is dirty too and keeps its own dot and its own button. Press one and the plan on
  the server is half-moved for as long as it takes to press the other — and the device
  still holds the truth, because the draft outranks it until it is saved.

  **The draft effect clears as well as writes**, which is the half this needed. Saving the
  last unsaved day leaves nothing on the device worth restoring, and nobody pressed the
  button that used to be the only thing that cleared it. For the same reason the restored
  banner is drawn only while something is still unsaved: it is about work waiting, not
  about how that work arrived.

  `saving` holds **what** is being written rather than whether anything is, so the plan's
  button and a day's cannot run at once and each knows which spinner is its own.

- **A plan is saved by a button, and what is unsaved lives on the device.** Every edit used to
  write the whole document, which lost data in two ways at once. A write *replaces* the document
  and several in flight are not ordered, so an earlier snapshot could land last and undo the three
  edits after it. And on a phone, switching app suspends the tab: anything not yet sent existed
  only in React state, so coming back showed whatever had reached the server. Both were reported
  as "my changes revert". Now an edit changes the screen and an effect writes the whole plan into
  localStorage under `plan-draft:{uid}:{planId}`; Save is one `updatePlan` for everything since
  the last press, and clears the draft. A draft found on load outranks Firestore — it exists only
  because edits were made and not saved — so it is restored rather than offered, with a line
  saying when it was written and a Discard beside Save for the case where it is not wanted.
  `beforeunload` warns on closing the tab, which is a courtesy and not the safety net: the draft
  survives that too, which is why there is no matching guard on the in-app links.
- **The day's note is written on every keystroke, not debounced.** It used to sit in the
  textarea's own state for 800ms before reaching the plan, which was the right trade when a change
  went straight to Firestore and is the wrong one now that it goes to a draft on the device: a
  debounce is a window in which the last thing you typed exists nowhere that survives the tab
  being suspended. Weeks fold, so only the open week's seven cards re-render, and a localStorage
  write of a small JSON document per keystroke is not something a keyboard can outrun.
- **A finished day or week folds on arrival, and never under your hand.** Whether one starts open
  is decided once, in a lazy `useState` initialiser; after that it is plain state. Deriving it
  every render would fold the card away as you ticked its last box, which is exactly how the
  review form's tag picker once closed itself when you picked the first tag.
- **A stored plan is normalised on read, not migrated.** Two shapes have existed: a flat `days`
  array of ticked tasks, and weeks of days whose tasks are counted. `normalizePlan` converts the
  first into the second on the way out of Firestore — one week holding the old days, `done: true`
  becoming one of one — and since `updatePlan` replaces the document, a plan rewrites itself the
  first time you touch it. Same habit as `betterMovesOf` and the pre-game ratings.
- **The tab says which section you are in, and says it first.** Every page was titled
  `Chess Games Dashboard`, so eight open tabs were eight identical labels and the only way
  to find the one with the plan in it was to open them. A browser gives a tab about a dozen
  characters before it truncates, which means the words that tell one from another have to
  be the *first* ones: the section leads and the app's own name trails, where losing it to
  the ellipsis costs nothing.

  `PageShell` is where it goes, because every page already hands it the section name for
  the heading — one component rather than fourteen. The heading and the tab are not always
  the same words, though, which is what the optional `tab` prop is for: a heading has the
  width of a page and a tab has a dozen characters, so `Learn from your mistakes` becomes
  `Learn`, and `Exercise guides` and `Exercise guide` become `Guides` and `Guide` rather
  than two labels that truncate to the same thing.

  **It is a rendered `<title>`, not `document.title` in an effect**, and the difference is
  a race you cannot see. Next **streams the metadata at the end of the document**, so the
  title element arrives *after* hydration has already run the effect and the page settles
  back to the layout's default — with nothing overwriting it afterwards, which is exactly
  what makes it look as though the effect never ran. React 19 hoists a `<title>` into the
  head from wherever it is rendered, so letting React own it removes the race and puts the
  right name in the server-rendered HTML, where there is no correction to see at all.

  The root layout therefore sets **no** title: a metadata one would be a second `<title>`,
  with which of the two the browser shows left to the order the document streamed in. The
  sign-in page has no `PageShell`, so it renders its own.

- **The deployed commit is on screen, signed in or not.** `NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA` is
  inlined into the browser bundle at build time, so `lib/version.ts` is a literal in the shipped
  JavaScript rather than a lookup and cannot drift from the code around it. It reads
  `production · df3cda7`, and `local · dev` when there is no deployment to name — which is the
  honest answer rather than a fake build number. It sits on the sign-in screen too, so a deploy
  can be checked without an account.
- **The home page scrolls and lays out in two columns.** It used to centre six cards in an
  `h-screen` box, which clipped the last one on a short window with no way to reach it, and the
  Sign out control sat inline against the title with nothing holding it off. It is now a bordered
  button with its own space, the page scrolls, and the cards go two across from `sm` up.
- **Dashboard filters live in the query string** (`readFilters` / `writeFilters`), seeded from
  `useSearchParams` and mirrored with `history.replaceState` so chip clicks stay instant and the
  back button is not flooded.

  **A value the panel can set and the reader cannot parse is worse than no filter at
  all**, and `source` was one for as long as uploads have existed. `readFilters` spelled
  the sites out as `chesscom || lichess`, written when there were two; the chip set
  `source=upload`, `writeFilters` duly put it in the address, and the reader handed back
  `both`. So the filter worked until the page was reloaded, linked to, or returned to
  from a game — and uploads were then invisible under `both`, so the slice did not widen
  on the way back, it emptied. `readSource` reads the vocabulary
  off `SOURCE_LABEL` instead, so a fourth source arrives readable rather than silently
  unreadable, with `Object.hasOwn` and not `in` — the first version of the fix used `in`,
  and a check caught that `?source=toString` was therefore a site.

  (Uploads were invisible under `any` at the time, which is what made a lost `source`
  filter empty the slice rather than widen it. `any` includes them now, so the same bug
  would merely show too much — still wrong, and no longer silent.)
- **A variation's games include its sub-variations** (`gameMatchesNode` unions the subtree), so a
  parent's totals always cover its children even when a game transposed straight into a child.

- **Past a saved line, the games are walked by the move.** The breakdown swept whatever no
  sub-variation claimed into **Other lines**, and the way round it was saving `4.Nc6`,
  `4.dxc4` and `4.a6` as openings to see their games. Now `branchesFrom` in `lib/opening.ts`
  gives every reply nobody saved a row of its own, read off the games, and *Not in a saved opening*
  is walked the same way from move one.

  **It is a filter on top of the opening, not instead of it.** `then` (`?then=e3,Nf6`) is
  the moves played after the line was first reached, so the slice stays *QGD Exchange* and
  adds *5. e3*, as deep as you press. It lives in `scopeGames`, so the mistakes page, the
  drill and a game's Newer / Older follow it. The moves belong to the line they were
  pressed on: `patchFilters` drops them when the opening changes, which is why every page
  patches its filters through that. The breadcrumb and *Back to* climb out a move at a time.

  **A branch is where somebody left the saved lines.** It was one row per next move at first, so a repertoire
  line saved as White offered `2. d4` with 66 games under an Exchange Variation holding 62
  of them: your own move, which is not a deviation. `isBranch` runs a row on through
  anything on the way to a saved sub-variation to the reply that leaves them: `2. d4 e6`.
  Your own move ends a row only where a saved line plays something else, and the row says
  what: `2. Nf3`, *You left your repertoire: d4 is saved here*. With nothing saved there,
  your move is not a deviation and is folded in too. *Back to* (`branchAbove`) skips the same moves. Where the slice
  holds games from both sides there is no one opponent, and every move is a branch.

  **A move's count is every game that played it**, including ones a deeper sub-variation
  also claims, because that is what pressing it shows; the note says how many reached no
  saved sub-variation. A move all of whose games are in one is left out, since it would
  repeat the row above it.

  **A line you transpose into is a saved line, so it sits with them.** It read
  `6. Nf3 Nc6 → with 6.e6` at the foot of the table, under moves nobody saved and with half
  a name. Now it is `→ Modern Defense › with 6.e6`, spelled out from where it parts with
  the picked line (`›` in front when it is under that line), above the unsaved moves, and
  pressing it opens that line. From there on its deviations are that line's to show, so they
  are not rows here. A game that left your lines here first and transposed afterwards is
  counted under the move too, and the row says how many.

  `then` is matched as it was played. Two orders of the same moves are two branches.

- **The openings list opens folded.** It drew every saved line at once. Now it is the top
  openings, each unfolding its own sub-variations, with a search over names *and* moves
  (`searchLines`, numbers optional) and a colour. A find opens the lines above it, and what
  is under a match stays reachable. A row prints only the moves it adds to the line above.
  What is unfolded is kept in `sessionStorage`, so Back from a line finds the list as it
  was. The form sits behind a button once there is something saved.

- **The move loop is a set of documents, and the form branches where the method
  branches.** It was a table in `lib/daily.ts` — four passes of named steps, each with
  its label, its prompt and its checklist — which is the right answer exactly once, for
  the method as it stood the week it was written. It was rewritten three times in as many
  months, every time as a deploy for a matter of procedure: Aagaard's three questions
  became Silman's, which became Azel Chua's five points, and the burger's four steps
  became three. None of that is code.

  So a step is a document in `moveSteps`: the question, what goes in the box, the
  checklist, the group it reads under and its `order`. Read at the point of display and
  stored nowhere else, so rewording one rewords it on the form, on `MethodCard` and in the
  post-mortem's own vocabulary at once — the section template's bargain, for the same
  reason. `MethodCard` and `MoveLogForm` both render the same documents, which is the rule
  `TRANSITIONS` and `ESSENTIALS_SECTIONS` already follow one level down: a step cannot be
  asked on the form and missing from the screen that teaches the procedure.

  **What stays in code is `MoveStepKind`**, and it is short because each entry is a
  different box and a different reading: a written answer, the **gate** that branches the
  loop, the **evaluation** with the line it is the value of, and a list of named **points**
  each judged for one side. A step you cannot file under one of them is usually two steps.
  Everything above that — how many there are, what they ask, what order they come in,
  which group they read as — is yours.

  **The groups are derived rather than stored**, the rule `timeControlsIn` already
  follows: consecutive steps sharing a name read under one
  heading, so naming a group is the whole of making one and there is no list to keep in
  step with the steps that name it.

  **A step's id is minted once and its wording is not**, which is the tag vocabulary's
  split and is what makes any of this safe: a move filed under a step keeps its filing
  through every rewording, and a count is only comparable across months if the thing
  counted stays the same thing. A filing naming a step you have since removed reads as
  *a step the loop no longer has* rather than vanishing, and the tally has no row for it,
  since its rows are the steps the loop holds; it still counts towards `filed`.

  **There is no legacy shape to read forward**, because there was nothing to read it
  forward *to*: the stored steps are the vocabulary now, so a log written against the old
  hardcoded ids names steps no document holds. Prod held no daily games when this landed,
  which is the only reason it could be done this way — and it is why `normalizeLog` keeps
  an answer whose step it does not recognise rather than dropping it: a step may be coming
  back, and the screens read by step, so an orphan answer is simply not drawn.

  `STARTER_STEPS` is the method as it stood when the loop became documents, offered on an
  empty collection rather than written on first load — seeding somebody's own collection
  unasked is a write nobody pressed, and it is a starting point rather than the answer,
  which is the whole reason these are documents.

  **A calculation is lines of text in a tree, and nothing plays them.** Written in one
  box a calculation was a paragraph with brackets in it — which line is the main one,
  which is a reply to which, which you threw out all had to be parsed back out of it.
  A `calc` step stores `calculations[stepId]` on the log: `CalcLine`s, each a text, an
  optional `holds` (drawn as *works*) / `rejected` with the reason, and its sub-variations as `children`.
  The rule down a line's left is its verdict, so the lines you ruled out read as ruled
  out at a glance. No board and no engine, deliberately: the point is to order the
  thinking, and a board would be a second copy of the line to keep in step with the
  text. Enter starts the next line at the same depth, `+ sub` a variation under it.

  **A reminder is a step with no box.** "Play the move" is part of the loop and has
  nothing to write under it; a textarea there is an empty field asking to be filled. A
  `reminder` draws its title and nothing else, and is left out of `logProgress` the way
  the gate is, since a step that asks for nothing cannot be left unanswered.

  **The evaluation lost its line box** once the calculation step existed: the lines are
  written there, and a second place for the same line is a second copy to keep in step.
  `line` is still on the log and still read back by the post-mortem for what was
  written before.

  **A step's kind can be changed after it is in use**, which was refused while the kind
  decided what was stored. Nothing written is lost by it: a written answer stays in its
  box (a `calc` step still draws the box while it holds anything), and verdicts,
  calculations and points are all kept by step id — `points` is now written and read
  whatever the kind — so switching back finds them where they were.

  **The loop is saved by a button, and the order waits for it.** Each step was its own
  document saved by its own button, and the ↑ ↓ beside it wrote both documents it
  swapped on the spot — so a list you had just rearranged was half on the server and
  half in flight, with nothing on screen saying which. Steps are dragged by a handle now
  (`useReorder`, the studies pages' hook), the drop changes the screen and nothing else,
  and **Save loop** writes every step that differs from the server's copy with its
  position as its `order`. A step's own button stays and saves only its fields, with the
  server's order, so it never commits a drag by accident. What is unsaved is derived
  against that baseline — `Unsaved: the order and 1 step` above and below the list, and
  `unsaved` or `moved` on each card — so dragging a step away and back reads as saved.

  The method it starts from is Azel Chua's burger **in the three steps the technique has** — count the
  material and name the imbalance, read the existing and potential threats, find the
  candidates worth calculating — with three things around it. A **book** pass in front,
  because a move already decided is not a move to think about, and because a deviation
  is the cheapest tactic in the game, so leaving book sends you to the burger rather
  than past it. An **evaluate** pass behind, for the positions the burger comes back
  empty from, which is most of them. And a **commit** pass at the end, unconditional:
  the evaluation, then the blunder check, because a club game is lost to what you
  allowed far more often than to what you missed.

  **v1 had four steps in the burger and it was the book's three said wrong.** It opened
  with *what am I playing for* — mate, convert, hold — which is a conclusion rather than
  a reading, and it put the material count in that step's checklist where the technique
  makes it the step. Then it split the motifs into *their threats* and *what I can hit*,
  which reads the board twice from two ends; the worked example in the book names
  White's loose rook and Black's loose pawns in one breath, because a threat is a fact
  about the position rather than about a player. So: material, threats, candidates.

  **Unprotected and hanging are two ledger states, not one word.** Unprotected is
  attackers equal to defenders — 0 for 0 as much as 2 for 2 — and hanging is attackers
  outnumbering them. The distinction is the whole mechanism of the technique: the move
  being hunted for is the one that *shifts the ledger*, so that after it two things are
  hanging and one move cannot cover both. A checklist saying only "loose pieces" cannot
  state that, which is why the two are separate lines.

  **The candidates step carries reciprocal thinking**, which is what completes the
  technique and comes from Gaprindashvili's *Imagination in Chess*. A candidate that
  fails is not discarded for a fresh guess: the fault it failed on is named, and the
  next candidate has to be one that fixes *that*. The commit check carries the same
  rule, because a blunder check that refutes your move is the same event one pass later.

  **The quiet pass is Azel Chua's evaluation technique**, and it replaced Silman's
  reassessment (which had replaced Aagaard's three questions). Five points — material,
  king safety, piece activity, centre control, pawn structure — each judged **equal,
  White better or Black better**, and the order is a hierarchy rather than a list: the
  highest point you lead on is what the position is played for. A lead in development
  is pressed with e5 even where a lower point offers a weak target, because a lead
  higher up is worth more and the activity is the one that evaporates if you wait. It
  ends in candidates, the way the burger does, so both branches arrive at Pass 3 with a
  move.

  The five are **chips, not a box**, because a verdict is one of three words and three
  chips are how this app picks one of a few — `FilterGrid` and `FilterRow`, the same
  rows the filter panel draws. `technique` on the log holds them, a point nobody pressed
  is absent rather than `equal` (not yet judged is a different answer from judged
  level), and pressing a verdict again clears it. The plan is **derived** under the
  chips — *play for piece activity · keep Black's king safety from growing* — by
  `techniqueLead`, the first point down the hierarchy favouring each side. Saying it is
  what makes pressing the chips the same act as deciding what to play for.

  Material is asked twice, once in each pass, and that is not the duplication the old
  shared-step rule was avoiding: the burger counts it to find tactics, the technique
  ranks it against four other things. The burger's step lost Silman's imbalance
  checklist, which had been there only so that the quiet pass could open with it done.

  **The evaluation is last, and that is now a matter of its `order` rather than of a
  file.** It sat at the top of the form, which asked for a number before anything had been
  read — and a number written first is a guess the reading then argues with, where the
  point is that the number comes *out* of the reading. So the starter set puts it after
  either branch and before the blunder check, which is about the move rather than the
  position; moving it is a press on the steps page.

  **The gate is a control, not a note.** Answering *yes, something concrete* takes every
  step marked `quiet` off the form, because there was nothing quiet to read; answering
  *no* puts them back. That is what keeps filling the form and running the loop the same
  act, instead of every box and a rule about which half to skip. It is a `gate` step
  standing where it is answered, so the branch is part of the loop rather than part of
  whatever screen draws it — and **there is one**, because the method has one branch:
  `concrete` is one field on the log, which is also what the post-mortem's calibration
  split is read off.

- **Book is the other branch, and it is nearly terminal.** It was a pass like the others,
  so a repertoire move opened ten boxes — asking what you are playing for and what their
  threats are about a move you are not choosing. That is the kind of question that gets
  answered "as usual" four times and then stops being read, which costs you the one
  question on the form that was worth asking.

  In book, the form is whatever you marked `book` and whatever you marked `always` —
  which in the starter set is the line you are in and the check that it survives their
  reply. **The commit check stays**, and that is the design rather than an oversight:
  playing a prepared move blind is exactly how a prepared line gets walked into, and it is
  the whole reason book is a pass at all rather than a reflex. The evaluation is not asked
  either — you are recalling a move, not judging a position, and a number written to
  fill a box would be scored by the post-mortem as an opinion you never held.

  `leftBookAt` is **on the game, not on each log**, because a game leaves book once:
  there is no coming back to it, so a flag per move would be a hundred copies of one
  fact and a hundred chances to disagree. Absent reads as still in book, which is true
  at the start of every game, and the control to end it sits on the move where you
  notice. Marking a move as book again puts the boundary at your *next* move rather
  than clearing it, which is both what that sentence means and how a mispress is undone
  from the move it was made on.

- **The steps are the failure vocabulary, which is the whole reason the loop is
  recorded.** Without a per-step artefact a post-mortem can only say the move was bad,
  and "the method did not work" trains nothing. With one, a mistake is filed under the
  step that should have caught it — the candidates step, the blunder check — and that is a
  row that can be counted over months by machinery this app already has: the tag
  vocabulary is stable ids with display names, which is exactly what a step document is,
  and the mistakes dashboard already adds them up.

- **The eval estimate is written on every move, and it is the value of a line.** It is
  the one field that scores against the engine with no interpretation at all — a number
  against a number — so it gives a calibration curve while everything else is still
  thin. It is **not** the gate: guessing an eval in order to decide whether to think
  strategically is circular, where "did a candidate produce something concrete" is a
  question you can actually answer.

  It is stored in **White's frame**, against the rest of the analysis layer, because it
  is typed in rather than derived: every board, readout and engine panel in the app shows
  White's, and asking for a number in the stored frame would be asking for the conversion
  the app already does in the other direction.

  `line` is what makes a disagreement attributable. The estimate is the value of the leaf
  of your own line, claimed as the value of the position, so when the engine disagrees
  there are two different findings: the line was wrong, which is **calculation**, or the
  line was right and its final position is not worth what you said, which is
  **judgement**. Without the line stored, only "guessed +1.5, engine says −0.3" survives,
  and that names neither.

- **A daily game is its own collection, and what you played is not stored on the log.**
  A game in progress has no finished move list, and an uploaded game's id is hashed from
  its moves — so there is nothing stable to hang a log on until it is over. `dailyGames`
  holds them and `gameId` joins the two once the game has been brought in. A log is keyed
  by the ply it produced, so entering a move you forgot earlier never re-files the rest,
  and the move itself is read from `moves[ply]` rather than copied onto the log: the PGN
  is the authority for what was played, here as everywhere else.

- **The post-mortem runs no engine, and that is what made it cheap.** A finished daily
  game is brought in as an ordinary game document and analysed by the first pass, one
  game at a time and on your press, the way any game is. `analysis.moves` then carries
  `cpBefore` and `cpAfter` per move of yours keyed by the absolute ply — which is exactly
  what a `MoveLog` is keyed by — so `lib/daily-review.ts` is a join and not a second
  engine. A second one would also have been a second answer to what a position is worth,
  which is the trap `reconcile` was written to get out of one level down.

  `uploadFrom` gives the game a `sourceId` of the **daily game's own id**, not a
  fingerprint of its moves. An upload is fingerprinted so two pastes of one game land on
  one document; here the daily game is the identity, so bringing it in again after
  correcting a move has to land on the same document rather than minting a second beside
  it. Its class is `daily` and its control is empty: there is no clock the rest of the app
  could compare at three days a move, and an invented one would put a chip in the Control
  row that nothing matches.

- **Two findings come out of it, because the log records two different things.** The
  **move** — the engine marked it, so a step missed something — and the **read**, where
  your evaluation landed in a different band from the engine's, so whatever you played you
  did not know where you stood. The second is the one nothing else in this app could ever
  have told you, and it is why the estimate is written on every move rather than only the
  quiet ones.

  It is compared by **band and not by centipawns**, because a band is the app's own
  vocabulary for where you stand and a threshold here would be a second private answer to
  what counts as a different position. Sixty centipawns out inside `level` is a good read;
  sixty across the edge of it is not, and only the band tells those apart.

  The guess is converted into the **stored** frame once, at the join. It is typed in
  White's because that is what every board and engine reading on screen shows, and
  everything the analysis layer stores — and every rule that reads it, `standingOf`
  included — is in your own.

- **The calibration is split by the gate, which is the only split worth drawing.** A move
  where the burger found something is a move whose evaluation you *calculated*; a move you
  called quiet is one you *judged*. Those are the two skills the loop separates, so one
  average over both would hide whichever of them is the problem.

- **`gate` and `none` are failures that are not steps.** The ten steps have boxes on the
  form; the gate is a chip, and it is very likely the most interesting row this will ever
  produce — a quiet position read as having something concrete in it, or a tactic you had
  and talked yourself out of. Leaving it out of the vocabulary would force the most
  structural failure in the method to be filed as something else.

  `none` is the escape hatch and it is not a shrug: it is the conclusion you reach after
  trying to name the step and finding there is not one. It is stored and then left out of
  every tally, the rule *hard to find* already follows — a move nothing would have caught
  must never read as a step that failed, or the one row you would act on is inflated by
  the moves you could do nothing about. `blamesAStep` is that rule, in one place.

  An unknown value is dropped on read, so a hand-edited document cannot invent a step for
  the table to count.

- **The tally is on the section, not only inside the game it came from.** One game says
  you missed their bishop once; six say which step of the loop you do not actually run.
  The per-game panel still carries its own, because that is the one you read while filing.

- **Every tag is one system.** Mistakes, studies, patterns, saved openings, drills and players each keep a
  vocabulary on the user document (`TAG_KINDS` in `lib/tags.ts` names the field), and all
  five are the same shape: groups of tags, each an id that never changes and a name that
  can, with an optional colour. So a tag can be renamed or moved between groups without
  touching anything carrying it. `/tags` keeps all of them, a tab each, and every section's
  "Tags" link opens its tab. `getVocabulary` / `saveVocabulary` read and write any of them;
  `TAG_SOURCES` in `lib/tag-sources.ts` is the only per-kind code — what carries the tag,
  how many, and how to take it off them. A new kind of tag is a row in `TAG_KINDS` and an
  entry in `TAG_SOURCES`, never a new system. The study and pattern lists were flat before
  groups; a flat list reads as one group called Tags.

  **Families became opening tags.** A saved line carries `tags` from the opening
  vocabulary, and **Opening tags** is a filter row of its own (`?otag=`), beside the Opening
  row rather than inside its dropdown: a tag and a line can be asked together, and a list of
  sixty lines is no place to find a tag. A game passes when it reaches any line carrying a
  picked tag; with no line picked the breakdown is one row per such line. An old
  `?opening=tag:<id>` link reads forward into the row. A `family` written before this reads forward as the
  tag of its name and is cleared on the next save of that line. A study started from an
  opening is filed under the studies' vocabulary by name (`ensureTagsNamed`) — opening, its
  colour and the line's own tags — adding any missing word to an Openings group.

- **A player's games are theirs, and are never in your games.** They live under the player,
  `players/{id}/games/{n}`, so nothing counting your results can see them. They are packed as
  JSON strings, several hundred games a document, because a document a game would be 500
  reads every time a player is opened. Clocks are dropped. `savePlayerGames` is the only
  writer, and `playerBody` never writes `reach` or `games`, so editing a name cannot lose them.

- **Your games together are matched, and linked by hand only where that fails.** An online
  game matches by account and an imported one by name or another spelling, so nothing has to
  be linked when you next sync. The picker is for a game whose PGN names them some other way.

- **A player is linked to the saved lines worth reading them in**, `openingIds` on the player.
  The Caro-Kann of somebody who never plays your Panov is noise, and so is a line you will
  not meet against an opponent. Linked lines are a list of their own above **Your openings**,
  which still holds everything, and they show on the players list. A linked line whose
  colour or period has no games stays listed, or there would be nowhere to take it off.

- **Every score on the players pages is for your side of the board.** *Playing against* turns
  their games round; *Playing as* leaves them. `otherSide` is the one place that happens.

## Checking the app on a throwaway account
**Signed-in checks run in Brave, through Claude in Chrome.** The desktop app's own
browser pane is not signed in and cannot be, since a Google sign-in is the user's to do.
The Brave window that the Claude in Chrome extension drives already holds the throwaway
test account, so open `http://localhost:3000` there (`yarn dev`) to check any screen
behind the sign-in. Before you write anything, confirm which account is signed in:
read the `firebase:authUser:<apiKey>` entry in `firebaseLocalStorageDb` and match its
key against `NEXT_PUBLIC_FIREBASE_API_KEY`, because two projects are signed in there.
It should be the test account. If it is the real one, only read, never save.

`scripts/dev-games.mjs` writes a sheet of games to paste into **Upload a game** on the
profile page, for a fresh account with nothing in it. Every move is played through
chess.js, so the file cannot hold an illegal one — which is the point of generating
rather than typing a famous game from memory — and the opponents are a crude heuristic
that likes captures, which is what makes them worth analysing: they are full of the kind
of mistake the engine is there to find. Seeded, so re-running it produces the same games
and a re-upload lands on the same document ids rather than near-duplicates. Both colours,
four controls, half of them carrying move times.

Uploaded games are in every slice now — `any` means any — so a dashboard that has just
taken a sheet in reads the count you expect. Narrowing to Chess.com or Lichess is how to
read your own record without them.

## Analysing the games
`.claude/skills/game-analysis` answers questions about the stored games, and its one rule
is that it never runs the engine. The app has already paid for the evaluations and the
second pass; a question about them is a file read. `scripts/pull.mjs` copies the user's
documents into a gitignored snapshot, `scripts/slice.ts` reads them the way `getGames`
does — settings in force, marks re-derived — and a report says its coverage, because a
breadth or a `holds` is only known for the marked moves someone has actually read. When
the data is missing the gap is the finding: the first pass is a button on a game's page
and the second is *Read N more* on the dashboard, and both are the user's to run.

## Conventions
- **Imports**: `@/*` alias for `src/*`
- **Components**: PascalCase exports, one per file
- **Styling**: Tailwind utilities on the tokens (`bg-page`, `bg-surface`, `border-line`, `text-ink`);
  the phone layout starts below 900px (`nav:` / `max-nav:`)
- **Auth guard**: wrap page bodies in `PageShell`, which handles loading and signed-out states
- **State**: page-level `useState`, derived values in `useMemo`; no global store

## Common Commands
```bash
yarn dev
yarn build
yarn lint
yarn test   # vitest: src/**/*.test.ts, the rules that have broken before
```

## Removed on purpose
- Per-game "ignore". Date and rating filters cover the same need without a stored flag, so the
  `ignored` field is no longer read or written. Old documents may still carry it; it is inert.

## Known limitations
- A repertoire holds about 6,000 moves a colour, since it is one document of 1 MB. Games are
  read against it for their first 60 half-moves, like the openings.
- Lichess arena *berserk* games halve the starting clock while still reporting the full
  `clock.initial`, so the first move's time is overstated for them. Nothing else is affected.
- `clocks` is null on games synced before clock capture existed; a re-sync backfills them.
- Lichess games synced before `ratingAfter` existed carry the rating from *before* the game.
  A re-sync fixes them; nothing can at read time, because the rating change was never stored.
- A sync no longer reads games it already has, beyond the last two days, so where this file
  says a re-sync repairs an old game, nothing in the app does that any more.

## Not built yet
- Dates for the repertoire's questions. What comes up is drawn by weight, as for mistakes, and
  nothing is scheduled. The daily goal is only on Practice, not on Home.
- Taking the repertoire out as a PGN. `/api/export` does not include it either.
- Drawing circles and arrows by touch, on any board: it takes the right button. They show on a
  phone.
- A drill over a study. The pieces are all there — a study names its patterns, and those
  already have the boundary drill behind them — but nothing yet asks a question *about a
  study*, and it is not obvious what the question would be.
- Any reading of a model game by the engine. They are somebody else's games, so the first
  pass has nothing to say about *your* mistakes in them; what it could give is the
  evaluation beside the commentary, which is a different feature from the one the engine
  panel is.
- Any reading of the step tally beyond the count: which steps fail together, whether a
  step stops failing after it has been named, how the calibration moves over months. The
  record is there for it now.
- Background or scheduled syncing
- Any training drill built from the tag counts — the database is read by eye for now
