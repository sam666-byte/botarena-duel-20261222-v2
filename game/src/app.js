import {
  BOT_NAMES, makeBot, runDuel, runLeaderboard, compareVersions,
  exportDuelLogJson, importDuelLogJson, START_CAPACITY,
} from "./engine.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

function fillBotSelect(el, selected) {
  el.innerHTML = BOT_NAMES.map((n) =>
    `<option ${n === selected ? "selected" : ""}>${n}</option>`).join("");
}
function fillVersionSelect(el, selected) {
  const opts = [];
  for (const n of BOT_NAMES) for (const v of [1, 2]) opts.push(n + " v" + v);
  el.innerHTML = opts.map((o) =>
    `<option ${o === selected ? "selected" : ""}>${o}</option>`).join("");
}
function botFromLabel(label) {
  const m = label.match(/^(.*) v([12])$/);
  return makeBot(m[1], Number(m[2]));
}

// Running totals for X and Y after k rows of a duel log.
function stateAt(log, k) {
  let capX = START_CAPACITY, capY = START_CAPACITY, scoreX = 0, scoreY = 0;
  for (let i = 0; i < k; i++) {
    const r = log.rows[i];
    // Half 1: X sits in seat A. Half 2: seats swapped, X in seat B.
    if (r.half === 1) { capX = r.capacityA; capY = r.capacityB; scoreX = r.scoreA; scoreY = r.scoreB; }
    else {
      capX = r.capacityB; capY = r.capacityA;
      const h1 = log.rows[29];
      scoreX = h1.scoreA + r.scoreB; scoreY = h1.scoreB + r.scoreA;
    }
  }
  if (k > 30 && k <= 60) { /* totals already include half 1 above */ }
  return { capX, capY, scoreX, scoreY };
}

function botCard(el, label, blurb, cap, score, isWinner) {
  el.className = "botcard card" + (isWinner ? " winner" : "");
  el.innerHTML = `<h3>${esc(label)}</h3><div class="blurb">${esc(blurb)}</div>
    <div class="score">${score}</div>
    <div class="meta">points · capacity left <b>${cap}</b> / ${START_CAPACITY}</div>
    <div class="capbar"><i style="width:${(cap / START_CAPACITY) * 100}%"></i></div>`;
}

function bidHtml(label, bid, valid) {
  const shown = bid === null ? "pass" : bid;
  const cls = bid === null ? "" : valid ? "good" : "bad";
  const note = bid === null ? "" : valid ? "valid" : "invalid";
  return `<div>${esc(label)}<b class="${cls}">${shown}</b><small>${note}</small></div>`;
}

function orderCard(el, log, k) {
  if (k === 0) {
    el.innerHTML = `<h3>Ready</h3><div class="big">30 orders × 2</div>
      <div class="whyline">Press play or step. Bids stay sealed until both bots have bid.</div>`;
    return;
  }
  const r = log.rows[k - 1];
  const seatX = r.half === 1 ? "A" : "B";
  const bidX = seatX === "A" ? r.bidA : r.bidB;
  const bidY = seatX === "A" ? r.bidB : r.bidA;
  const validX = seatX === "A" ? r.validA : r.validB;
  const validY = seatX === "A" ? r.validB : r.validA;
  el.innerHTML = `<h3>Half ${r.half} · order ${r.order} / 30</h3>
    <div class="big">${r.size} units · ceiling ${r.ceiling}</div>
    <div class="whyline">cost ${r.cost} · seats: ${esc(log.botX)} = ${seatX}, ${esc(log.botY)} = ${seatX === "A" ? "B" : "A"}</div>
    <div class="bids">${bidHtml(log.botX, bidX, validX)}${bidHtml(log.botY, bidY, validY)}</div>
    <div class="whyline">${r.winner ? `<b>${esc(r.winner)}</b> wins, +${r.profit} pts` : "Nobody wins this order"} — ${esc(r.why)}</div>`;
}

function whyText(log, k) {
  if (k === 0) return "Step forward: each order explains both sealed bids, validity and the winner.";
  const r = log.rows[k - 1];
  const parts = [
    `Order ${r.order} (half ${r.half}): ${r.size} units, ceiling ${r.ceiling}, cost ${r.cost}.`,
    `Seat A bid ${r.bidA === null ? "pass" : r.bidA}${r.bidA !== null && !r.validA ? " (invalid: must beat cost, fit ceiling and capacity)" : ""}, ` +
    `seat B bid ${r.bidB === null ? "pass" : r.bidB}${r.bidB !== null && !r.validB ? " (invalid)" : ""}.`,
    r.winner
      ? `${r.winner} took it (${r.why}) and earned bid − cost = +${r.profit}. Capacity now A ${r.capacityA}, B ${r.capacityB}.`
      : `No valid bid, so the order went to nobody and no capacity was spent.`,
  ];
  if (k === 60) parts.push(`Final: ${log.botX} ${log.totalX} — ${log.botY} ${log.totalY}. Result: ${log.result}.`);
  return parts.join(" ");
}

// ---------- Arena ----------
let arenaLog = null, arenaK = 0, arenaTimer = null;
function newArenaDuel() {
  arenaLog = runDuel(makeBot($("arena-x").value), makeBot($("arena-y").value), $("arena-seed").value || "seed");
  arenaK = 0;
  stopArena();
  renderArena();
}
function renderArena() {
  const log = arenaLog, k = arenaK;
  const st = stateAt(log, k);
  $("arena-seed-show").textContent = log.seed;
  $("arena-hash-show").textContent = log.hash;
  $("arena-result-show").textContent =
    k === 60 ? `${log.result} (${log.totalX}–${log.totalY})` : `${log.totalX}–${log.totalY} at the end`;
  $("arena-pos").textContent = `order ${k} / 60`;
  botCard($("card-x"), log.botX, makeBot(log.botX.replace(/ v\d$/, "")).blurb, st.capX, st.scoreX,
    k === 60 && log.result === log.botX);
  botCard($("card-y"), log.botY, makeBot(log.botY.replace(/ v\d$/, "")).blurb, st.capY, st.scoreY,
    k === 60 && log.result === log.botY);
  orderCard($("order-now"), log, k);
  const head = `<tr><th>Half</th><th>#</th><th>Size</th><th>Ceil</th><th>Cost</th>
    <th>Bid A</th><th>Bid B</th><th>Winner</th><th>+Pts</th><th>Cap A</th><th>Cap B</th><th>Score A</th><th>Score B</th></tr>`;
  $("arena-table").innerHTML = head + log.rows.slice(0, k).map((r, i) =>
    `<tr class="${i === k - 1 ? "now" : ""}"><td>${r.half}</td><td>${r.order}</td><td>${r.size}</td>
     <td>${r.ceiling}</td><td>${r.cost}</td><td>${r.bidA ?? "pass"}</td><td>${r.bidB ?? "pass"}</td>
     <td>${esc(r.winner ?? "—")}</td><td>${r.profit}</td><td>${r.capacityA}</td><td>${r.capacityB}</td>
     <td>${r.scoreA}</td><td>${r.scoreB}</td></tr>`).join("");
  const wrap = $("arena-table").parentElement;
  wrap.scrollTop = wrap.scrollHeight;
}
function stopArena() {
  if (arenaTimer) clearInterval(arenaTimer);
  arenaTimer = null;
  $("arena-play").textContent = "▶ Play";
}
$("arena-new").onclick = newArenaDuel;
$("arena-step").onclick = () => { stopArena(); arenaK = Math.min(60, arenaK + 1); renderArena(); };
$("arena-back").onclick = () => { stopArena(); arenaK = Math.max(0, arenaK - 1); renderArena(); };
$("arena-play").onclick = () => {
  if (arenaTimer) { stopArena(); return; }
  if (arenaK >= 60) arenaK = 0;
  $("arena-play").textContent = "⏸ Pause";
  arenaTimer = setInterval(() => {
    arenaK = Math.min(60, arenaK + 1);
    renderArena();
    if (arenaK >= 60) stopArena();
  }, 650);
};

// ---------- Replay ----------
let replayLog = null, replayK = 0;
function openReplay(log) {
  replayLog = log || runDuel(makeBot($("replay-x").value), makeBot($("replay-y").value),
    $("replay-seed").value || "seed");
  replayK = 0;
  renderReplay();
}
function renderReplay() {
  const log = replayLog, k = replayK;
  const st = stateAt(log, k);
  $("replay-seed-show").textContent = log.seed;
  $("replay-hash-show").textContent = log.hash;
  $("replay-pos").textContent = `order ${k} / 60`;
  $("replay-range").value = k;
  botCard($("replay-card-x"), log.botX, "", st.capX, st.scoreX, k === 60 && log.result === log.botX);
  botCard($("replay-card-y"), log.botY, "", st.capY, st.scoreY, k === 60 && log.result === log.botY);
  orderCard($("replay-order"), log, k);
  $("replay-why").textContent = whyText(log, k);
}
$("replay-open").onclick = () => openReplay();
$("replay-fwd").onclick = () => { replayK = Math.min(60, replayK + 1); renderReplay(); };
$("replay-back").onclick = () => { replayK = Math.max(0, replayK - 1); renderReplay(); };
$("replay-range").oninput = (e) => { replayK = Number(e.target.value); renderReplay(); };

// ---------- Leaderboard ----------
function runBoard() {
  const { rows, matches } = runLeaderboard($("board-seed").value || "liga");
  $("board-table").innerHTML =
    `<tr><th>#</th><th>Bot</th><th>Played</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th>Total score</th><th>Avg score</th></tr>` +
    rows.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(r.name)}</b></td><td>${r.played}</td>
      <td>${r.wins}</td><td>${r.draws}</td><td>${r.losses}</td><td><b>${r.points}</b></td>
      <td>${r.score}</td><td>${r.average}</td></tr>`).join("");
  $("board-matches").innerHTML =
    `<tr><th>Match (both seat orders)</th><th>Seed</th><th>Score</th><th>Log hash</th></tr>` +
    matches.map((m) => `<tr><td>${esc(m.x)} vs ${esc(m.y)}</td><td>${esc(m.seed)}</td>
      <td>${m.totalX}–${m.totalY}</td><td>${m.hash}</td></tr>`).join("");
}
$("board-run").onclick = runBoard;

// ---------- Version compare ----------
function runVersions() {
  const botX = botFromLabel($("ver-x").value);
  const botY = botFromLabel($("ver-y").value);
  const opponents = BOT_NAMES.filter((n) => n !== botX.name).slice(0, 3);
  const seeds = $("ver-seeds").value.split(",").map((s) => s.trim()).filter(Boolean);
  const r = compareVersions(botX, botY, opponents, seeds.length ? seeds : ["s1"]);
  $("ver-summary").innerHTML =
    `<div><span>${esc(botX.label)} TOTAL</span><strong>${r.totalX}</strong></div>
     <div><span>${esc(botY.label)} TOTAL</span><strong>${r.totalY}</strong></div>
     <div><span>DIFFERENCE (Y − X)</span><strong>${r.diff >= 0 ? "+" : ""}${r.diff}</strong></div>
     <div><span>DUELS WON X / Y</span><strong>${r.winsX} / ${r.winsY}</strong></div>`;
  $("ver-table").innerHTML =
    `<tr><th>Opponent</th><th>Seed</th><th>${esc(botX.label)}</th><th>Opp</th><th>${esc(botY.label)}</th><th>Opp</th></tr>` +
    r.runs.map((x) => `<tr><td>${esc(x.opponent)}</td><td>${esc(x.seed)}</td><td>${x.scoreX}</td>
      <td>${x.oppVsX}</td><td>${x.scoreY}</td><td>${x.oppVsY}</td></tr>`).join("");
  $("ver-changed").innerHTML =
    `<tr><th>Opponent</th><th>Seed</th><th>Half</th><th>Order</th><th>Size</th><th>Ceil</th><th>With X</th><th>With Y</th></tr>` +
    (r.changed.length ? r.changed.map((c) => `<tr><td>${esc(c.opponent)}</td><td>${esc(c.seed)}</td>
      <td>${c.half}</td><td>${c.order}</td><td>${c.size}</td><td>${c.ceiling}</td>
      <td>${esc(c.before)}</td><td>${esc(c.after)}</td></tr>`).join("")
      : `<tr><td colspan="8">No order changed — the versions played identically on these seeds.</td></tr>`);
}
$("ver-run").onclick = runVersions;

// ---------- Developer export / import ----------
$("dev-export").onclick = () => {
  $("dev-json").value = exportDuelLogJson(arenaLog);
  $("dev-status").textContent = "Exported seed " + arenaLog.seed + ", hash " + arenaLog.hash;
};
$("dev-download").onclick = () => {
  const blob = new Blob([exportDuelLogJson(arenaLog)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "botarena-duel-" + arenaLog.seed + ".json";
  a.click();
  URL.revokeObjectURL(a.href);
};
$("dev-import").onclick = () => {
  try {
    const log = importDuelLogJson($("dev-json").value);
    $("dev-status").textContent =
      `Hash verified ✓ seed ${log.seed}, ${log.botX} ${log.totalX}–${log.totalY} ${log.botY}, loaded into Replay.`;
    openReplay(log);
    replayK = 60;
    renderReplay();
  } catch (err) {
    $("dev-status").textContent = "Import refused: " + err.message;
  }
};

// ---------- Tabs + boot (screenshot states via #shot=...) ----------
function show(screen) {
  document.querySelectorAll("#tabs button").forEach((b) =>
    b.classList.toggle("on", b.dataset.screen === screen));
  document.querySelectorAll(".screen").forEach((s) =>
    s.classList.toggle("on", s.id === "screen-" + screen));
}
$("tabs").addEventListener("click", (e) => {
  if (e.target.dataset.screen) show(e.target.dataset.screen);
});

fillBotSelect($("arena-x"), "Taktik");
fillBotSelect($("arena-y"), "Sprint");
fillBotSelect($("replay-x"), "Taktik");
fillBotSelect($("replay-y"), "Sprint");
fillVersionSelect($("ver-x"), "Taktik v1");
fillVersionSelect($("ver-y"), "Taktik v2");
newArenaDuel();
openReplay();
runBoard();
runVersions();

const shot = new URLSearchParams(location.hash.slice(1)).get("shot");
if (shot === "arena") { arenaK = 17; renderArena(); show("arena"); }
else if (shot === "replay") { replayK = 42; renderReplay(); show("replay"); }
else if (shot === "board") show("board");
else if (shot === "versions") show("versions");
else if (shot === "dev") { $("dev-export").click(); show("dev"); }
