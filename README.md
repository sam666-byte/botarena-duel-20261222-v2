# BotArena — a replayable duel arena for autonomous bots

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/sam666-byte/botarena-duel-20261222-v2/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/sam666-byte/botarena-duel-20261222-v2/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Two bot strategies duel over sealed-bid delivery orders. Watch a duel
live, replay a loss order by order from its seed, run a round-robin
leaderboard, and compare two versions of your bot on identical tasks.

## Open the app

No build step, no network. Serve `game/` with any static server and
open it in desktop Chrome:

```
cd game && python3 -m http.server 8000
# then open http://localhost:8000
```

## The duel

- Exactly 30 delivery orders; each needs 1–5 capacity units and pays
  at most a ceiling of 8–28 points.
- Each bot starts each playing with 24 capacity units.
- Both bots see the order size, the ceiling and their own remaining
  capacity, then submit one hidden integer bid, or pass.
- A bid is valid only above the bot's cost (3 points per unit), not
  above the ceiling, and within remaining capacity.
- The lowest valid bid wins; equal bids go to **seat A** (fixed seat
  priority, shown in the app). No valid bid: the order goes to nobody.
- The winner spends the capacity and earns its bid minus its cost.
- The same order sequence is played twice with the seats swapped.
  Higher total score wins the duel; equal totals are a draw.

## Screens

1. **Arena** — pick bot X, bot Y and a seed; play, pause, step forward
   and back through all 60 orders with both bids, the winner, capacity
   left and running score visible. Seed and log hash are on screen.
2. **Replay** — reopen any finished duel from its seed and step order
   by order; each order says why it was won or lost. Seed and log hash
   are shown large.
3. **Leaderboard** — round-robin of all five built-in bots, each pair
   in both seat orders, with wins, draws, losses, league points
   (3 per win, 1 per draw) and average score.
4. **Version compare** — version X vs version Y against the same three
   opponents on the same seeds, with the score difference and every
   order where the result changed.
5. **Developer** — the bot interface, plus JSON export and import of a
   full duel log, verified against its hash on import.

## Built-in bots (deterministic)

Sprint (low bids, volume), Marge (margin first), Taktik (adapts to
capacity versus orders left), Zufall-fix (seeded pseudo-random) and
Kapten (guards capacity for big orders). Each also ships a v2 variant
for the comparison screen.

## Bot interface

A bot is a JavaScript function that receives the visible state and
returns a bid or pass:

```js
function bid(state) {
  // state: { orderIndex, ordersLeft, size, ceiling, cost,
  //          capacityLeft, score, seat, seed }
  if (state.capacityLeft < state.size) return null; // pass
  return state.cost + 2;
}
```

To add a bot, add an entry to the `bots` table in `game/src/engine.js`
(`makeBot`) and its name to `BOT_NAMES`; it then appears in every
picker, the leaderboard and version compare. The engine
(`runDuel`, `runLeaderboard`, `compareVersions`, `exportDuelLogJson`,
`importDuelLogJson`) is plain ES modules with no dependencies.

## Determinism

Orders come from a seeded PRNG and every bot is deterministic, so the
same seed and the same two bots always produce exactly the same duel
log and the same log hash. Export a log as JSON, change one number,
and import refuses it: the hash no longer matches.

## Entry program

`main.ts` (Node 22) copies `game/` and `screenshots/` to
`MAKEFUN_OUTPUT_DIR` (default `out/`) and writes `dossier.json` with
the kit's `buildDossier` from `vendor/makefun-game.ts`, unchanged.

MIT licensed; see `LICENSE`. No real money, tokens, wallets, payments,
sign-in, tracking or network requests anywhere in the app.
