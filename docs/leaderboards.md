# Leaderboards and verifiable ratings (design)

No server of ours. The aim is ratings that anyone can **check**, not ratings nobody can cheat.

## What can be proven

| Claim | Proof | Status |
|---|---|---|
| These two players played this game | Both sign its opening before the first move | built |
| These were the moves | Each move is signed by its mover and chained to the one before | built |
| X checkmated Y (or drew by rule) | Replaying the signed moves; the loser's consent is not needed | built |
| Y resigned, or ran out of time | Y signs that statement | built |
| Y walked out of a lost game | Cannot be proven (no trusted clock). Recorded as unfinished, unrated | built |
| X did not hide a lost game | Each opening carries X's game number, so gaps and doubles show | built |
| X is one person | Not provable. A Google sign-in makes extra identities cost more | proposed |
| X did not use a chess engine | Not provable | accepted risk |

## Ratings

Each device computes ratings itself from the records it holds, with the same Elo rule used against the
computer. Same records, same numbers. Against farming: at most 3 rated games a day between the same two
players, and a rating stays provisional until it has 10 games against 4 different opponents.

## Where records travel (your choice)

- **Circle (recommended to start).** When two phones connect they swap recent records. The board shows
  you, your opponents, and theirs. Nothing new to trust.
- **World.** Also post records to public Nostr relays (free, run by strangers, they store small signed
  notes). Near-global board. Relays may drop data, see IP addresses, and published games cannot be recalled.

## Google sign-in (your idea, ranked play only)

- Ask for the `openid` scope **only**. The token then holds an opaque account number and no name or email.
  **The ready-made "Sign in with Google" button and Android's sign-in sheet must not be used:** their
  tokens carry name, email and photo, which every opponent would receive.
- The request's `nonce` is the fingerprint of the phone's key, so Google's signature ties account to key.
  Opponents verify it themselves. A new phone signs in again and keeps its rating.
- One web flow serves the browser and the app (the app opens the system browser and returns by link), so
  no Google Play library is needed.
- **Catch:** Google changes its signing keys. An old token can only be checked against an archive of those
  keys, for example a daily job saving them to the GitHub repository. Everyone then trusts that archive.
- Needs from you: a Google Cloud project with an OAuth client, and a privacy page.
- Casual games stay sign-in free.

## Built

Records kept on the device, signed during two-player games, published to three relays when both players
opt in, and a leaderboard screen. Players with no chain of games to you are ranked below those who have one.

## Not built yet

Google sign-in. Direct phone-to-phone swapping of records (the relays cover it for now).
