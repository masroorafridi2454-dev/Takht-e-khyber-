# TAKHT-E-KHYBER

A two-player strategy board game on an 11x11 grid (White vs Brown). Built with React, TypeScript and Vite.
The game engine (`src/engine`) is independent of the UI (`src/components`, `src/hooks`).

## Run

    npm install
    npm run dev        # play locally
    npm test           # engine unit tests + render check
    npm run build      # typecheck and production build in dist/
    npm run build:single   # one self-contained HTML file in dist-single/

## Layout

- `src/engine/` rules only: coordinates, setup, one move generator per piece (`movement/`), protection,
  King charges, special moves, victory, game state and save validation.
- `src/engine/config.ts` rules the rulebook marks as needing confirmation (Horse teleport squares,
  how ring routes block).
- `src/components/`, `src/hooks/useGame.ts`, `src/styles/` the interface.
- `src/engine/__tests__/` unit tests for every piece, the King, special moves, turns and saving.

## Rules decisions made with the game's creator

- Each King starts with 1 charge and only begins charging after its first move; it moves forward only.
- Only the Cheetah, the Bear and Pawns landing on Pawns jump. The Horse and Lion do not.
- Horse and Lion ring squares off the straight line need one of the two L-shaped routes to be empty.
- Dog and Lion spray kill the whole diagonal Pawn line and land on the last Pawn's square.
- The Elephant moves one square in any direction, cannot capture, and only a Lion can kill it.

## Not defined in the rulebook (so not implemented)

Draws, stalemate, repetition and turn limits. The danger check ignores the enemy King as an attacker.

## Modes

- **Classic**: the original start. Its engine output is locked by a golden snapshot test
  (`classic-regression.test.ts`), so any change to Classic fails the tests.
- **Freestyle**: build any starting position (`engine/position.ts`). Pieces may go on any square, any number of
  pieces up to the army limits, exactly one King per side on the King Road (not on the Throne), then choose who
  moves first. Start builds a normal game with `buildGame`, so every rule is identical to Classic.
  Arrangements are saved by name (`engine/positionStorage.ts`) and always validated when loaded.
- **Sandbox**: `engine/sandbox.ts`. Real legal moves go through `applyMove` and are recorded. Repositioning, adding
  and removing pieces are separate experimental edits that never create moves. Undo/redo, King charges and an
  optional alternate-turns switch.

Storage keys are separate per mode, so no mode can overwrite another's saves.

## Analysis (Stage 1)

`src/engine/analysis/` reads the position and never changes it. It uses the real `legalMoves` and the engine's
own `resolveMove`, so it has no movement rules of its own, and the engine never imports it (tests enforce both).

- `blockedSquares`: squares a piece could reach on an empty board but cannot now, with the reason.
- `analyzePosition`: real capturing threats for each side, Elephant protection, opportunities for the side to
  move (captures, spray, Smash, teleport, Lion creation, reaching the Throne) and King routes to F6.

- `previewMove` (Stage 2): the position after a legal move, built by the real `applyMove` on a copy, with a
  comparison of threats, King exposure, protection, attacking chances and road blocks. Nothing is committed
  until you choose "Play this move".

- `tree.ts` / `summary.ts` (Stage 3): an analysis tree of full positions, each produced by the real `applyMove`
  from its parent, so turns alternate exactly like a real match. Navigation (back, next, original position,
  alternatives), pinning up to 3 lines and a plain-count comparison. It works on a copy of the match.

- `search.ts` / `evaluate.ts` / `weights.ts` (Stage 4): alpha-beta negamax over the real rules, with move ordering,
  killer moves, a Zobrist-hashed transposition table, iterative deepening, a one-step capture search at the leaves,
  and multi-line reporting. It is a generator that `runSearch` drives in short slices, so the page stays responsive
  and the search can be stopped. A test proves it returns exactly the same value as plain minimax on small
  positions. `applyValidatedMove` (in `gameState.ts`) is the same move application as `applyMove`, without a second
  validation; a test proves they agree.
- The evaluation scores nine factors (material by piece role, King route, King safety, mobility and Lion activity,
  attacking chances, Elephant protection, Pawn formations, charges, centre control) and explains each one.
  The weights in `weights.ts` are starting estimates to tune later. It is an estimate, never a certainty.

Measured speed (on the build server): depth 3 in under a second from the start position and depth 4 in about two
seconds. Expect a phone to be several times slower. Depth 5 can take much longer and is capped at 30 seconds.

- `discover.ts` (Stage 5): combination discovery from search results, with no list of known strategies. A line is
  reported when it is worth clearly more at full depth than after only its first move (a hidden payoff), or forces
  a win. Tags such as "Three Pawns become a Lion", "Diagonal spray", "King Smash", "Elephant protection supports the
  attack" or "Bear blocks the enemy King's road" only describe what happens in the line. Every line is replayed by
  the real engine. Results are limited by the search depth and are not a complete list.

Planned stage: a computer opponent that reuses the same search.

## King Road rule (set by the game's creator)

A piece other than the King that stands on the grey King Road cannot move to another road square: it must leave
the road first (either side) and may come back onto any road square its movement reaches. As the King is always on
the road, a piece standing on the road can never capture him; he can only be captured from outside the road. The
King is not limited by this. It lives in one place, `legalMoves` in `src/engine/movement/index.ts`, so the server,
the computer, the analysis and every mode follow it. Tests: `src/engine/__tests__/road.test.ts`.

## Online play (private rooms, no accounts, free on Vercel)

Open **ONLINE_SETUP.md** for the step-by-step guide to putting the game on Vercel for free.

How it works
- `api/room.js` is one small Vercel function (built from `server/vercel.ts`; `npm run build` regenerates it).
  A browser sends it small requests: create a room, join, ask for news, move, resign, rematch.
- The function is the referee. Each move is checked by the same rules engine the browser uses (`applyMove`),
  so an illegal or out-of-turn move is refused even if someone modifies their copy of the page.
  A move also carries the number of moves already played, so a double tap or a retry cannot play twice.
- A room is a small piece of data kept for 6 hours in a free Upstash Redis database (`server/store.ts`), changed
  with a compare-and-set so two requests at the same moment cannot both win. It holds no accounts.
- The chess clock is worked out from timestamps by the server (`src/online/roomLogic.ts`): untimed, or 5, 10, 15
  or 30 minutes each. It starts when both players are in, counts only the side to move, and a player whose time
  reaches zero loses on time. The page only draws the numbers.
- Each page asks for news every 2 to 6 seconds (slower when the tab is hidden), so a move appears within about
  two seconds. A player counts as disconnected after about 25 seconds without asking, and can rejoin with the same
  link: the seat is kept by a secret token in their browser. There is no forfeit for disconnecting in an untimed
  game; in a timed game the clock keeps running.
- A third person opening the link watches and cannot move.

Check your setup: open `https://your-site/api/room` in a browser. It should say `"storage":"upstash","ready":true`.

Run it on your own computer (rooms are kept in memory, so this is only for testing)

    npm install
    npm run build:all
    npm start              # http://localhost:8080 in two browser windows

Free-plan limits: asking for news uses database requests. A game uses very roughly 3,000 to 4,500 per hour of
play. Check Upstash's current free limits before relying on it for a lot of games.

The single-file page published in the chat has no server, so its menu has no "Play online" button
(`npm run build:single` sets `VITE_ONLINE=false`).

## Sound and the victory call

See **SOUNDS.md**. A central audio manager (`src/audio/audioManager.ts`) makes every sound; `src/audio/events.ts`
decides which sound a move makes from the engine's own record of the move; `src/audio/synth.ts` holds the built-in
sounds; `src/components/VictoryScreen.tsx` is the "Khyber sta shwal" victory presentation. Saved games and rooms
still use storage keys starting with `theboard-` so nothing saved under the old name is lost.

## Computer opponent

`src/engine/ai/` (Stage 1 of the AI plan). `chooseMove` runs the shared search (`runSearch`) and picks from its
ranked options; every candidate comes from the real move generator, so the move is always legal. The computer
sees only the board, like a person. Levels are settings only (search depth, thinking time, how often a weaker
option is chosen on purpose, and which strategic factors it judges by): see `levels.ts`. Five levels are built,
Beginner to Expert, and a "Move now" button makes the computer play the best move found so far.
A match is stored as a start plus the list of moves and rebuilt by replaying them through the engine, which is
what makes undo and saving exact. Tests include two computers playing 60 moves with no illegal move.

### How strong are the levels? (measured, small sample)

`tools/tournament.ts` plays the levels against each other (each pairing as White and as Brown, 30 to 40 moves per
game, adjudicated by material if nobody wins). Results from the build machine:

- Short thinking limit (1.5 s per move): L2 beat L1 2-0, L3 beat L2 2-0, L5 beat L1 2-0. L3 v L4 and L4 v L5 were
  drawn in both games, so that run could not separate levels 3, 4 and 5.
- Real thinking limits: L4 beat L3 1.5-0.5 and L5 beat L3 1.5-0.5.
- Not shown: Expert (5) against Hard (4) at their real limits. Two games per pairing is a very small sample, so
  these results show the order of the lower levels, not exact strengths. Phones are slower than the build machine,
  so on a phone the harder levels reach less depth in the same time.

Run it yourself: `npx esbuild tools/tournament.ts --bundle --platform=node --format=esm --outfile=/tmp/t.mjs && node /tmp/t.mjs`
(options: `PAIRS=3-4,4-5 CAP_MS=20000 MAX_PLIES=30`).

### Why this move? and match review (Stage 3 of the AI plan)

- `ai/explain.ts`: after the computer moves, the player can ask why. The answer is assembled from the computer's
  own work and nothing else: the move preview (what the move does), how each evaluation factor changed, the
  search's ranked alternatives (or a quick extra look for levels that only rank one line), tempting moves that
  its preview shows to be flawed (for example "looked tempting but was avoided: Exposes its King"), the line it
  expected, and the search facts. When a weaker level deliberately plays a lower-ranked move, it says so.
  Available for the computer's latest move in the current session.
- `ai/review.ts` and the Review screen: replays a game through the engine, evaluates every position, draws the
  evaluation over the game, and lists the biggest swings for each side. The evaluation is an estimate, and the
  screen says so.
