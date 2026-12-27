# Game review and coaching (plan)

After a game, grade each of your moves, explain the turning points and let you try them again.
Lozza is the default engine. Steps 1 to 3 are built (the game just finished can be reviewed, with
explanations for seven common mistakes). Released in 1.6; from 1.7 the analysis starts by itself when a game ends.

## What the player gets

1. A **Review** button, available once a game is over.
2. A summary: what you did well first, then up to three turning points.
3. Every move marked. Only the turning points are explained.
4. At a turning point: **find a better move** first, then the answer and the punishment played out on the board.

You review your own side against the AI or a friend, and both sides in hot-seat.

## Grading

The engine score (from the mover's side) becomes a winning chance, `1 / (1 + 10^(-cp / 400))`.
A move is graded by how much of that chance it gave away.

| Mark | Rule (starting values, tuned in step 0) |
|---|---|
| Positive | Lost under 2%, and notable: the only good move, wins material, finds mate or meets a threat |
| Neutral | Lost under 5%. Also forced moves and the first few opening moves |
| Inaccuracy | 5 to 10% |
| Mistake | 10 to 20% |
| Blunder | 20% or more, or allows or misses a forced mate |

Better options: up to two of the engine's top three, favouring the simplest one within 3% of the best.

## Explanations

Each detector is a pure function of the position, the move and the engine's reply line. It speaks only when
the grade shows a real loss **and** the reply line bears it out. If none fires, show the line and say no more.

- First release: piece left hanging, losing exchange, free piece missed, mate missed, mate allowed,
  fork allowed, stalemate given while winning.
- Later: pin and skewer, back rank, early queen, same piece moved twice, king left in the centre.

Each has a short fixed text: what happened, why it costs you, and a habit that avoids it.

## Engine

- Ship an unmodified Lozza release build in `public/engine/`, with its licence file, run as a Web Worker.
- Talk to it only in standard UCI, behind one interface, so Stockfish can be offered later.
- Search each position once, `MultiPV 3`, fixed `go nodes` budget so results repeat. A move's score is the
  score of the position it leads to (Lozza has no `searchmoves`).
- Send `position startpos moves ...` so repetitions are seen.
- The AI opponents keep the current engine.

## Rules

- No analysis, and no looking at past reviews, while a game with another device is running.
- Starting a new game stops the analysis. It resumes when the review is reopened.
- Saved games record which engine and version graded them.

## Code

All new, under `src/review/`:

| File | Job |
|---|---|
| `uci.ts` | Parse engine output |
| `engine.ts` | Worker wrapper: position in, ranked lines out |
| `analyse.ts` | Walk a game, report progress, cancel |
| `grade.ts` | Winning chance and marks |
| `exchange.ts` | Who comes out ahead on a square |
| `detect.ts`, `explain.ts` | Patterns and their texts |
| `record.ts`, `store.ts` | Save games in a new IndexedDB database, newest 200 |
| `view.ts`, `screen.ts` | What to show, and the DOM for it |

Existing code: a button in `index.html` and a few added lines in `src/main.ts` to save a finished game and
open the review. The ending film is not changed. The board uses the existing `review()` for stepping through
and `pickMove()` for retries.

## Steps

Each step writes its tests first and adds them to `npm test`. `screen.ts` gets DOM tests using jsdom.

0. **Trial (go or no-go).** Run Lozza in a worker in the browser and on the Android phone. Compare the
   256 and 1024 builds. Check the output format, about 30 positions with known answers, and whether
   `pickMove()` can be abandoned safely. Target: a 60-move game analysed in under 60 seconds on the phone.
1. **Analysis core:** `uci`, `engine`, `analyse`, `grade`, `record`, `store`.
2. **Review screen:** button, summary, marked moves, turning points, retry, reply played on the board.
3. **Explanations:** `exchange`, `detect`, `explain`.
4. **Later:** habits across games ("undefended pieces in 4 of your last 5"), drills from your own blunders,
   optional Stockfish download.

Steps 1 to 3 are released together.

## Risks

| Risk | Answer |
|---|---|
| Too slow on phones | Smaller build, fewer nodes, show results as they arrive |
| Lozza misjudges positions | The known-answer positions; the engine can be swapped |
| Its score scale skews the grades | Tune the thresholds in step 0 |
| A confident but wrong explanation | Detectors must agree with the engine; tests include look-alikes that must stay silent |
| Casual licence wording | Keep the licence with the app; ask the author to confirm |

Not included: analysis during play, time-use coaching (move times are not recorded), and an LLM coach.

## Trial results (step 0, 27 December 2026)

Lozza v12.0, on the development PC only. **The phone has not been timed**, so the go decision is provisional.

| Check | 256 build (0.7 MB) | 1024 build (2.3 MB) |
|---|---|---|
| Mate in 1 (12 positions), 50k nodes | 12 | 12 |
| Mate in 2 (12), 50k / 200k nodes | 8 / 10 | 10 / 12 |
| Free queen or rook taken (12), 50k nodes | 11 | 12 |
| Stalemate traps avoided (6), 50k nodes | 6 | 6 |
| Planted queen blunders caught (30), 10k and 50k nodes | 30 | 30 |
| 120-ply game in a browser worker, 50k nodes | 26 s | 41 s |
| Same, 100k nodes | 54 s | not run |

Positions came from random play and were checked by a separate move generator. They are easier and less
natural than real games, and planted queen blunders are the easiest kind.

- Output is standard UCI (`score cp` / `score mate`, `multipv`, `bestmove`).
- **Borderline marks are unstable.** The deepest run (1024, 200k) graded two moves in the test game as
  mistakes (11 to 12%), and no other setting graded either one that high.
- Abandoning a retry looks safe if the screen calls `review()`, which blocks taps in both renderers. A later
  `pickMove()` replaces the old one. This is from reading the code, not from running it.

### Changes to the plan

- Ship the **256 build only**, starting at 50k nodes.
- Search each flagged move again with four times the nodes before naming it a turning point.
- Time the 256 build on a real phone at the start of step 1. If a 60-move game takes over 60 seconds, use
  fewer nodes.
