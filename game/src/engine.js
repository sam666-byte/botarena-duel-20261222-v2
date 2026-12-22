// BotArena duel engine: sealed-bid delivery orders, fully deterministic.
// A bot is a function bid(state) -> integer bid, or null to pass.
// state = { orderIndex, ordersLeft, size, ceiling, cost, capacityLeft,
//           score, seat, seed }  (only what that bot may see)

export const ORDER_COUNT = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

export function hashSeed(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeRng(seedText) {
  let a = hashSeed(seedText) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ordersFromSeed(seed) {
  const rng = makeRng("orders:" + seed);
  const orders = [];
  for (let i = 0; i < ORDER_COUNT; i++) {
    const size = 1 + Math.floor(rng() * 5);
    const ceiling = 8 + Math.floor(rng() * 21);
    orders.push({ index: i + 1, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

function clampBid(want, state) {
  if (state.capacityLeft < state.size) return null;
  const bid = Math.round(want);
  if (bid <= state.cost || bid > state.ceiling) return null;
  return bid;
}

// Five deterministic reference bots. version 2 nudges each strategy a
// little, which is what the version-comparison screen measures.
export function makeBot(name, version = 1) {
  const v = version === 2 ? 1 : 0;
  const bots = {
    Sprint: {
      blurb: "Bids just above cost to win volume early.",
      bid(s) { return clampBid(s.cost + 1 + v, s); },
    },
    Marge: {
      blurb: "Holds out for a fat margin, passes thin orders.",
      bid(s) {
        const want = s.cost + Math.max(4, Math.round((s.ceiling - s.cost) * (0.55 - v * 0.1)));
        return clampBid(want, s);
      },
    },
    Taktik: {
      blurb: "Adapts margin to capacity left versus orders left.",
      bid(s) {
        const pressure = s.capacityLeft / Math.max(1, s.ordersLeft);
        const share = pressure > 1.4 ? 0.25 : pressure > 0.8 ? 0.45 : 0.7;
        return clampBid(s.cost + Math.max(1, Math.round((s.ceiling - s.cost) * (share - v * 0.08))), s);
      },
    },
    "Zufall-fix": {
      blurb: "Seeded pseudo-random bids, same seed same bids.",
      bid(s) {
        const rng = makeRng(s.seed + ":" + s.seat + ":" + s.orderIndex + ":v" + version);
        if (rng() < 0.15) return null;
        const span = s.ceiling - s.cost;
        if (span < 1) return null;
        return clampBid(s.cost + 1 + Math.floor(rng() * span), s);
      },
    },
    Kapten: {
      blurb: "Guards capacity for big orders, cheap on small ones.",
      bid(s) {
        if (s.size >= 4 && s.ordersLeft > 6 && s.capacityLeft < 12) return null;
        const extra = s.size >= 4 ? 2 : 5 - v;
        return clampBid(s.cost + extra, s);
      },
    },
  };
  const bot = bots[name];
  if (!bot) throw new Error("unknown bot: " + name);
  return { name, version, label: name + " v" + version, blurb: bot.blurb, bid: bot.bid };
}

export const BOT_NAMES = ["Sprint", "Marge", "Taktik", "Zufall-fix", "Kapten"];

// One playing of the order sequence. Seat A wins equal bids (fixed,
// shown in the UI). Each bot starts this playing with 24 capacity.
export function playHalf(orders, seatA, seatB, seed, half) {
  const side = {
    A: { bot: seatA, capacity: START_CAPACITY, score: 0, won: 0 },
    B: { bot: seatB, capacity: START_CAPACITY, score: 0, won: 0 },
  };
  const rows = [];
  for (const order of orders) {
    const bids = {};
    for (const seat of ["A", "B"]) {
      const me = side[seat];
      const state = {
        orderIndex: order.index, ordersLeft: ORDER_COUNT - order.index + 1,
        size: order.size, ceiling: order.ceiling, cost: order.cost,
        capacityLeft: me.capacity, score: me.score, seat, seed,
      };
      let raw = null;
      try { raw = me.bot.bid(state); } catch { raw = null; }
      const valid = Number.isInteger(raw) && raw > order.cost &&
        raw <= order.ceiling && me.capacity >= order.size;
      bids[seat] = { bid: Number.isInteger(raw) ? raw : null, valid };
    }
    let winner = null;
    let why;
    if (bids.A.valid && bids.B.valid) {
      if (bids.A.bid < bids.B.bid) { winner = "A"; why = "lower valid bid"; }
      else if (bids.B.bid < bids.A.bid) { winner = "B"; why = "lower valid bid"; }
      else { winner = "A"; why = "equal bids, seat A priority"; }
    } else if (bids.A.valid) { winner = "A"; why = "only valid bid"; }
    else if (bids.B.valid) { winner = "B"; why = "only valid bid"; }
    else why = "no valid bid, order goes to nobody";
    let profit = 0;
    if (winner) {
      profit = bids[winner].bid - order.cost;
      side[winner].capacity -= order.size;
      side[winner].score += profit;
      side[winner].won += 1;
    }
    rows.push({
      half, order: order.index, size: order.size, ceiling: order.ceiling,
      cost: order.cost, bidA: bids.A.bid, bidB: bids.B.bid,
      validA: bids.A.valid, validB: bids.B.valid,
      winnerSeat: winner,
      winner: winner ? side[winner].bot.label : null,
      profit, why,
      capacityA: side.A.capacity, capacityB: side.B.capacity,
      scoreA: side.A.score, scoreB: side.B.score,
    });
  }
  return { rows, scoreA: side.A.score, scoreB: side.B.score };
}

// A duel: same 30 orders twice, seats swapped, higher total wins.
export function runDuel(botX, botY, seed) {
  const orders = ordersFromSeed(seed);
  const first = playHalf(orders, botX, botY, seed, 1);
  const second = playHalf(orders, botY, botX, seed, 2);
  const totalX = first.scoreA + second.scoreB;
  const totalY = first.scoreB + second.scoreA;
  const log = {
    app: "BotArena", version: 1, seed: String(seed),
    botX: botX.label, botY: botY.label,
    seatPriority: "A", startCapacity: START_CAPACITY,
    orders, rows: [...first.rows, ...second.rows],
    totalX, totalY,
    result: totalX > totalY ? botX.label : totalY > totalX ? botY.label : "draw",
  };
  log.hash = logHash(log);
  return log;
}

export function logHash(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0");
}

// Developer export / import: the whole duel log as JSON, hash-checked.
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (log.app !== "BotArena" || !Array.isArray(log.rows) || log.rows.length !== 60) {
    throw new Error("not a BotArena duel log (want 60 order rows)");
  }
  const recomputed = logHash(log);
  if (recomputed !== log.hash) {
    throw new Error("hash mismatch: log says " + log.hash + ", recomputed " + recomputed);
  }
  return log;
}

// Round-robin: every pair, both seat orders, 3 league points a win.
export function runLeaderboard(seedBase) {
  const table = new Map(BOT_NAMES.map((n) => [n, {
    name: n, played: 0, wins: 0, draws: 0, losses: 0, points: 0, score: 0,
  }]));
  const matches = [];
  for (let i = 0; i < BOT_NAMES.length; i++) {
    for (let j = i + 1; j < BOT_NAMES.length; j++) {
      for (const [x, y] of [[BOT_NAMES[i], BOT_NAMES[j]], [BOT_NAMES[j], BOT_NAMES[i]]]) {
        const seed = seedBase + "-" + x + "-vs-" + y;
        const log = runDuel(makeBot(x), makeBot(y), seed);
        const tx = table.get(x), ty = table.get(y);
        tx.played++; ty.played++;
        tx.score += log.totalX; ty.score += log.totalY;
        if (log.totalX > log.totalY) { tx.wins++; ty.losses++; tx.points += 3; }
        else if (log.totalY > log.totalX) { ty.wins++; tx.losses++; ty.points += 3; }
        else { tx.draws++; ty.draws++; tx.points++; ty.points++; }
        matches.push({ x, y, seed, totalX: log.totalX, totalY: log.totalY, hash: log.hash });
      }
    }
  }
  const rows = [...table.values()]
    .map((r) => ({ ...r, average: (r.score / r.played).toFixed(1) }))
    .sort((a, b) => b.points - a.points || b.score - a.score);
  return { rows, matches };
}

// Version X vs version Y against the same three opponents, same seeds.
export function compareVersions(botX, botY, opponents, seeds) {
  const runs = [];
  const changed = [];
  let totalX = 0, totalY = 0, winsX = 0, winsY = 0;
  for (const oppName of opponents) {
    for (const seed of seeds) {
      const a = runDuel(botX, makeBot(oppName), seed);
      const b = runDuel(botY, makeBot(oppName), seed);
      totalX += a.totalX; totalY += b.totalX;
      if (a.totalX > a.totalY) winsX++;
      if (b.totalX > b.totalY) winsY++;
      runs.push({ opponent: oppName, seed, scoreX: a.totalX, oppVsX: a.totalY, scoreY: b.totalX, oppVsY: b.totalY });
      for (let k = 0; k < a.rows.length; k++) {
        const ra = a.rows[k], rb = b.rows[k];
        if (ra.winner !== rb.winner || ra.profit !== rb.profit) {
          changed.push({
            opponent: oppName, seed, half: ra.half, order: ra.order,
            size: ra.size, ceiling: ra.ceiling,
            before: ra.winner ? ra.winner + " +" + ra.profit : "nobody",
            after: rb.winner ? rb.winner + " +" + rb.profit : "nobody",
          });
        }
      }
    }
  }
  return { runs, changed, totalX, totalY, winsX, winsY, diff: totalY - totalX };
}
