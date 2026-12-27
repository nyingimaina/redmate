# Teaching plan: beginner to club player

**Goal:** Redmate makes its players measurably better, and practising is something they want to do.
**Player:** knows how the pieces move; anywhere from first games up to a solid club player.
Step A shipped in 1.6, steps B and C in 1.7, the book and stories in 1.8. No real beginners have tried them yet; step D is not started. It builds on the game review ([review.md](review.md)).

## Principles

1. **Ask before telling.** The player predicts or tries first.
2. **Practise recall.** Ideas return later, at widening intervals, not reread.
3. **One thing at a time.** One lesson per game; one new pattern before mixing.
4. **Feedback at once, about the board**, not about the person.
5. **Right difficulty.** Mostly solvable with effort; easier after repeated misses.
6. **Show real progress only.** No streaks, points, badges, daily pressure or nagging.

## The loop

Play a game, review it, take away one lesson, drill it, then meet it again in play.

- **Review:** as now, but "Show answer" sits behind hints:
  what is under threat? then which piece should move? then the move.
- **Lesson:** the weakness that cost the most recently. A board example, one question, three or four drills.
- **Practice:** due cards first, then new drills. A session ends when it is done, in a few minutes.

## Skills, in order

| Stage | Skills |
|---|---|
| 1. Stop losing pieces | what is attacked, what is defended, hanging pieces, safe captures |
| 2. See the finish | mate in 1, escaping check, back rank, stalemate |
| 3. Simple tactics | fork, pin, skewer, discovered attack, trapped piece |
| 4. Look ahead | opponent's threats, mate in 2, removing the defender |
| 5. Good habits | develop, castle, king safety, not moving one piece twice early |
| 6. Endings | king and queen, king and rook, pawn races, opposition |

A skill is **new**, **learning**, **solid** or **rusty**. Solid (starting value): 8 of the last 10 first
tries right, on at least two different days. It turns rusty when a due card is missed or the mistake
returns in a game. A new player takes a short placement set instead of starting at the bottom.

## Mistake deck

- Each turning point becomes a card: the position, the good moves, the skill.
- A card returns after 1, 3, 7, 16 and 35 days (starting values). A miss sends it back to 1 day.
- Accept any move about as good as the best.
- Cards only for clear errors (not borderline marks, which can flip between analyses).
- "Play it out": continue the position against the engine and convert it.

## Puzzle supply

Your own mistakes are too few at first. The
[Lichess puzzle database](https://database.lichess.org/#puzzles) is released under CC0 (checked
27 December 2026), with a rating and themes for each puzzle.

- A script picks a few thousand well-liked puzzles per skill and level, and they ship with the app.
  Measured: 2,113 puzzles, about 200 KB. `scripts/buildpuzzles.ts` rebuilds them; then run
  `scripts/checkpuzzles.ts`, which drops any answer the engine does not bear out.
- In that format the first listed move is the opponent's; the player solves from the next one.
- Themes are tagged automatically, so check samples of each skill by hand. Stage 5 and parts of stage 1
  need hand-made positions.

## Coach during play (unrated games, off by default)

Before a move that loses material or allows mate takes effect: "What can they capture now?" The player
may take it back or keep it. Never available in ranked or two-player games.

## Fit to level

- Judge a beginner on material and mate; add positional slips as their skills turn solid.
- Show moves on the board with highlights; notation is secondary until the player is used to it.
- The current AI makes random slips, which is not how people err. Test whether its levels suit learning.

## How we know it works

Kept on the device, no accounts: material blunders per game over the last 20 games, first-try success on
due cards, and skills solid. The player sees the same numbers.

## Build order

| Step | What | Done when |
|---|---|---|
| A | Mistake deck, scheduler, hint ladder, practice screen | A mistake from a game returns on schedule |
| B | Puzzle pack, skill states, placement, one lesson per game | Stages 1 to 3 can be learned end to end |
| C | Coach during play, level-aware grading, play it out | Tried by a few real beginners |
| D | Stages 4 to 6 | Each has drills and a lesson |

Tests come first at each step. The scheduler and skill states are pure functions with a clock passed in.
New code goes under `src/learn/`.

## Stories

Learn has a shelf of stories behind openings, famous games and endings (`src/learn/stories.ts`): a tale
with its sources, the moves one tap at a time, then one idea. A three-story pilot; no telemetry, so
whether they are read is learnt by watching players and asking them.

## The book

Six chapters from first moves to club player (`src/learn/chapters.ts`, read by `book.ts`): words, boards
that make the reader move, puzzles, and a challenge against the computer. Boards are checked by rule in
`booktest.ts` and against the engine by `scripts/checkbook.ts`; rerun both after changing a position.

## Risks and open points

| Point | Response |
|---|---|
| Practice feels like homework | Short sessions that end; positions from your own games; no penalties for absence |
| Lessons get repetitive | Several wordings and examples per skill; writing them is real work to budget |
| Wrong skill tagged | Only tag when a detector or puzzle theme is clear |
| Deck piles up after a break | Cap a session; oldest clear errors first |
| Unproven benefit | Watch real beginners before building step D |
| Limit | This aims at club strength, not beyond |
