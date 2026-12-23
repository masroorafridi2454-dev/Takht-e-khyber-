// src/online/protocol.ts
var CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
var CODE_LENGTH = 5;
var isCode = (s) => typeof s === "string" && s.length === CODE_LENGTH && [...s].every((c) => CODE_ALPHABET.includes(c));
var TIME_CONTROLS = [0, 5, 10, 15, 30];
var KINDS = ["move", "capture", "smash", "teleport", "stack", "spray"];
function parseMove(x) {
  if (!x || typeof x !== "object") return null;
  const m = x;
  if (!Number.isInteger(m.pieceId) || !Number.isInteger(m.row) || !Number.isInteger(m.col)) return null;
  if (!KINDS.includes(m.kind)) return null;
  if (m.dir !== void 0 && m.dir !== -1 && m.dir !== 1) return null;
  const out = { pieceId: m.pieceId, row: m.row, col: m.col, kind: m.kind };
  if (m.dir !== void 0) out.dir = m.dir;
  return out;
}

// src/engine/coordinates.ts
var SIZE = 11;
var name = (r, c) => String.fromCharCode(65 + r) + (c + 1);
var inBoard = (r, c) => r >= 0 && r < SIZE && c >= 0 && c < SIZE;
var forward = (s) => s === "W" ? 1 : -1;
var foe = (s) => s === "W" ? "B" : "W";
var THRONE = [5, 5];
var isRoad = (r, c) => c === 0 && r <= 5 || r === 5 || c === 10 && r >= 5;
var ROAD = [];
for (let r = 0; r <= 5; r++) ROAD.push([r, 0]);
for (let c = 1; c <= 10; c++) ROAD.push([5, c]);
for (let r = 6; r <= 10; r++) ROAD.push([r, 10]);

// src/engine/initialSetup.ts
var ROW_A = [
  "King",
  "Dog",
  "Elephant",
  "Bear",
  "Cheetah",
  "Lion",
  "Cheetah",
  "Deer",
  "Rabbit",
  "Elephant",
  "Dog"
];
function createInitialPieces() {
  const white = ROW_A.map((type, col) => ({ type, row: 0, col }));
  white.push({ type: "Horse", row: 1, col: 0 });
  for (let col = 1; col < 11; col++) white.push({ type: "Pawn", row: 1, col });
  const pieces = [];
  let id = 1;
  for (const w of white) {
    pieces.push({ id: id++, side: "W", type: w.type, row: w.row, col: w.col });
    pieces.push({ id: id++, side: "B", type: w.type, row: 10 - w.row, col: 10 - w.col });
  }
  return { pieces, nextId: id };
}

// src/engine/kingCharges.ts
var INITIAL_CHARGES = 1;
function nextCharges(charges, kingMoved, side, movedKing) {
  const c = { ...charges };
  const k = { ...kingMoved };
  if (movedKing) {
    c[side] = 0;
    k[side] = true;
  } else if (k[side]) {
    c[side] += 1;
  }
  return { charges: c, kingMoved: k };
}

// src/engine/board.ts
var pieceAt = (ps, r, c) => ps.find((p) => p.row === r && p.col === c);

// src/engine/protection.ts
function isZoned(ps, side, r, c) {
  return ps.some(
    (p) => p.type === "Elephant" && p.side !== side && Math.max(Math.abs(p.row - r), Math.abs(p.col - c)) === 1
  );
}
function landing(ps, p, r, c, ring = false) {
  if (!inBoard(r, c) || isZoned(ps, p.side, r, c)) return null;
  const q = pieceAt(ps, r, c);
  if (!q) return "move";
  if (q.side === p.side || q.type === "Elephant" && !ring) return null;
  return "capture";
}

// src/engine/config.ts
var RULES = {
  /** Horse teleport: where the Horse lands (same column, own side). */
  teleportRow: (side) => side === "W" ? 0 : 10,
  /** Row on which the Horse may teleport (far end of enemy territory). */
  teleportFromRow: (side) => side === "W" ? 10 : 0,
  /**
   * Horse / Lion ring squares that are not in a straight line: 'any' = at least one of the two
   * L-shaped routes must be empty, 'all' = both routes must be empty.
   */
  ringRoutes: "any"
};

// src/engine/movement/helpers.ts
var mv = (p, row, col, kind, dir) => ({
  pieceId: p.id,
  row,
  col,
  kind,
  dir
});
var ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function slide(s, p, dirs) {
  const out = [];
  for (const [dr, dc] of dirs) {
    let r = p.row + dr;
    let c = p.col + dc;
    while (inBoard(r, c)) {
      const k = landing(s.pieces, p, r, c);
      if (!k) break;
      out.push(mv(p, r, c, k));
      if (k === "capture") break;
      r += dr;
      c += dc;
    }
  }
  return out;
}
function ringOpen(ps, p, a, b) {
  const sa = Math.sign(a);
  const sb = Math.sign(b);
  const paths = Math.abs(a) === 2 ? [[[sa, 0], [2 * sa, 0]], [[0, sb], [sa, sb]]] : [[[0, sb], [0, 2 * sb]], [[sa, 0], [sa, sb]]];
  const clear = (path) => path.every(([x, y]) => !pieceAt(ps, p.row + x, p.col + y));
  return RULES.ringRoutes === "any" ? paths.some(clear) : paths.every(clear);
}

// src/engine/movement/bear.ts
var PATTERN = [[0, 1], [0, 2], [1, 0], [1, 1], [1, 2]];
function bearMoves(s, p) {
  const f = forward(p.side);
  const out = [];
  for (const [a, b] of PATTERN) {
    const r = p.row + a * f;
    const c = p.col + b * f;
    const k = landing(s.pieces, p, r, c);
    if (k) out.push(mv(p, r, c, k));
  }
  return out;
}

// src/engine/movement/cheetah.ts
var KNIGHT = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
function cheetahMoves(s, p) {
  const out = [];
  for (const [a, b] of KNIGHT) {
    const k = landing(s.pieces, p, p.row + a, p.col + b);
    if (k) out.push(mv(p, p.row + a, p.col + b, k));
  }
  return out;
}

// src/engine/movement/deer.ts
function deerMoves(s, p) {
  const out = [];
  for (const dr of [-1, 1]) {
    for (const dc of [-1, 1]) {
      if (pieceAt(s.pieces, p.row + dr, p.col + dc) || pieceAt(s.pieces, p.row + 2 * dr, p.col + 2 * dc)) continue;
      const r = p.row + 3 * dr;
      const c = p.col + 3 * dc;
      const k = landing(s.pieces, p, r, c);
      if (k) out.push(mv(p, r, c, k));
    }
  }
  return out;
}

// src/engine/movement/spray.ts
function sprayMoves(s, p) {
  const f = forward(p.side);
  const r0 = p.row + f;
  const first = pieceAt(s.pieces, r0, p.col);
  if (!first || first.side === p.side || first.type !== "Pawn" || isZoned(s.pieces, p.side, r0, p.col)) return [];
  const out = [];
  for (const d of [-1, 1]) {
    let r = r0 + f;
    let c = p.col + d;
    let last = null;
    for (; ; ) {
      const x = pieceAt(s.pieces, r, c);
      if (x && x.side !== p.side && x.type === "Pawn") {
        last = [r, c];
        r += f;
        c += d;
      } else break;
    }
    if (last) out.push(mv(p, last[0], last[1], "spray", d));
  }
  return out;
}

// src/engine/movement/dog.ts
function dogMoves(s, p) {
  const r = p.row + forward(p.side);
  const out = [];
  const q = pieceAt(s.pieces, r, p.col);
  const pawn = !!q && q.side !== p.side && q.type === "Pawn";
  if (inBoard(r, p.col) && !isZoned(s.pieces, p.side, r, p.col) && (!q || pawn)) out.push(mv(p, r, p.col, q ? "capture" : "move"));
  return [...out, ...sprayMoves(s, p)];
}

// src/engine/movement/elephant.ts
function elephantMoves(s, p) {
  const out = [];
  for (let a = -1; a <= 1; a++) {
    for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue;
      const r = p.row + a;
      const c = p.col + b;
      if (inBoard(r, c) && !pieceAt(s.pieces, r, c) && !isZoned(s.pieces, p.side, r, c)) out.push(mv(p, r, c, "move"));
    }
  }
  return out;
}

// src/engine/movement/horse.ts
var OFFSETS = [[2, -1], [2, 0], [2, 1], [1, -2], [1, 2], [0, -2], [0, 2]];
function horseMoves(s, p) {
  const f = forward(p.side);
  const out = [];
  for (const [a, b] of OFFSETS) {
    if (a === 2 && b === 0 && pieceAt(s.pieces, p.row + f, p.col)) continue;
    if (a === 0 && pieceAt(s.pieces, p.row, p.col + Math.sign(b))) continue;
    if (Math.abs(a) + Math.abs(b) === 3 && !ringOpen(s.pieces, p, a * f, b)) continue;
    const k = landing(s.pieces, p, p.row + a * f, p.col + b);
    if (k) out.push(mv(p, p.row + a * f, p.col + b, k));
  }
  if (p.row === RULES.teleportFromRow(p.side)) {
    const r = RULES.teleportRow(p.side);
    if (landing(s.pieces, p, r, p.col)) out.push(mv(p, r, p.col, "teleport"));
  }
  return out;
}

// src/engine/movement/king.ts
function isAttacked(s, side, r, c) {
  const king = s.pieces.find((x) => x.side === side && x.type === "King");
  if (!king) return false;
  const pieces = s.pieces.filter((x) => x.id === king.id || !(x.row === r && x.col === c)).map((x) => x.id === king.id ? { ...x, row: r, col: c } : x);
  const hypo = { ...s, pieces };
  return pieces.some((e) => e.side !== side && e.type !== "King" && legalMoves(hypo, e).some((m) => m.row === r && m.col === c));
}
function kingMoves(s, p) {
  const n = s.charges[p.side];
  if (n < 1) return [];
  const out = [];
  const i0 = ROAD.findIndex(([r, c]) => r === p.row && c === p.col);
  const dir = p.side === "W" ? 1 : -1;
  for (let i = 1; i <= n; i++) {
    const j = i0 + dir * i;
    if (j < 0 || j >= ROAD.length) break;
    const [r, c] = ROAD[j];
    const q = pieceAt(s.pieces, r, c);
    if (q) {
      if (i === 1 && n >= 3 && q.side !== p.side && q.type !== "Elephant" && !isZoned(s.pieces, p.side, r, c) && !isAttacked(s, p.side, r, c))
        out.push(mv(p, r, c, "smash"));
      break;
    }
    if (isZoned(s.pieces, p.side, r, c) || isAttacked(s, p.side, r, c)) break;
    out.push(mv(p, r, c, "move"));
    if (r === THRONE[0] && c === THRONE[1]) break;
  }
  return out;
}

// src/engine/movement/lion.ts
function lionMoves(s, p) {
  const out = slide(s, p, ORTHO);
  for (let a = -2; a <= 2; a++) {
    for (let b = -2; b <= 2; b++) {
      if (Math.max(Math.abs(a), Math.abs(b)) !== 2 || Math.abs(a) === 2 && Math.abs(b) === 2 || a === 0 || b === 0) continue;
      if (!ringOpen(s.pieces, p, a, b)) continue;
      const k = landing(s.pieces, p, p.row + a, p.col + b, true);
      if (k && !out.some((m) => m.row === p.row + a && m.col === p.col + b)) out.push(mv(p, p.row + a, p.col + b, k));
    }
  }
  for (const sp of sprayMoves(s, p)) {
    const i = out.findIndex((m) => m.row === sp.row && m.col === sp.col);
    if (i >= 0) out.splice(i, 1);
    out.push(sp);
  }
  return out;
}

// src/engine/movement/pawn.ts
function pawnMoves(s, p) {
  if ((p.stack ?? 1) > 1) return [];
  const out = [];
  const tryTo = (r, c) => {
    if (!inBoard(r, c) || isZoned(s.pieces, p.side, r, c)) return;
    const q = pieceAt(s.pieces, r, c);
    if (!q) out.push(mv(p, r, c, "move"));
    else if (q.side !== p.side) {
      if (q.type !== "Elephant") out.push(mv(p, r, c, "capture"));
    } else if (q.type === "Pawn") out.push(mv(p, r, c, "stack"));
  };
  tryTo(p.row + 1, p.col);
  tryTo(p.row - 1, p.col);
  for (const dr of [-1, 1]) {
    for (const dc of [-1, 1]) {
      tryTo(p.row + dr, p.col + dc);
      if (!pieceAt(s.pieces, p.row + dr, p.col + dc)) tryTo(p.row + 2 * dr, p.col + 2 * dc);
    }
  }
  return out;
}

// src/engine/movement/rabbit.ts
var rabbitMoves = (s, p) => slide(s, p, ORTHO);

// src/engine/movement/index.ts
var roadRestricted = (p, row, col) => p.type !== "King" && isRoad(p.row, p.col) && isRoad(row, col);
function legalMoves(s, p) {
  const moves = unrestrictedMoves(s, p);
  return p.type !== "King" && isRoad(p.row, p.col) ? moves.filter((m) => !roadRestricted(p, m.row, m.col)) : moves;
}
function unrestrictedMoves(s, p) {
  switch (p.type) {
    case "King":
      return kingMoves(s, p);
    case "Pawn":
      return pawnMoves(s, p);
    case "Dog":
      return dogMoves(s, p);
    case "Rabbit":
      return rabbitMoves(s, p);
    case "Deer":
      return deerMoves(s, p);
    case "Horse":
      return horseMoves(s, p);
    case "Bear":
      return bearMoves(s, p);
    case "Lion":
      return lionMoves(s, p);
    case "Cheetah":
      return cheetahMoves(s, p);
    case "Elephant":
      return elephantMoves(s, p);
  }
}

// src/engine/specialMoves.ts
function resolveMove(pieces, mover0, m, nextId) {
  let ps = pieces.map((p) => ({ ...p }));
  const mover = ps.find((p) => p.id === mover0.id);
  const captured = [];
  let kingCaptured = false;
  let special;
  let id = nextId;
  const kill = (x) => {
    captured.push(x.type + ((x.stack ?? 1) > 1 ? " stack" : ""));
    if (x.type === "King") kingCaptured = true;
    ps = ps.filter((y) => y.id !== x.id);
  };
  const f = forward(mover.side);
  if (m.kind === "spray") {
    kill(pieceAt(ps, mover.row + f, mover.col));
    const d = m.dir ?? 0;
    let r = mover.row + 2 * f;
    let c = mover.col + d;
    let x;
    while ((x = pieceAt(ps, r, c)) && x.side !== mover.side && x.type === "Pawn") {
      kill(x);
      r += f;
      c += d;
    }
    mover.row = m.row;
    mover.col = m.col;
    special = "Diagonal spray";
  } else if (m.kind === "stack") {
    const q = pieceAt(ps, m.row, m.col);
    ps = ps.filter((y) => y.id !== mover.id);
    if ((q.stack ?? 1) + 1 >= 3) {
      ps = ps.filter((y) => y.id !== q.id);
      ps.push({ id: id++, type: "Lion", side: mover.side, row: m.row, col: m.col });
      special = "Three Pawns became a Lion";
    } else {
      q.stack = (q.stack ?? 1) + 1;
      special = "Pawn stack";
    }
  } else {
    const q = pieceAt(ps, m.row, m.col);
    if (q) kill(q);
    mover.row = m.row;
    mover.col = m.col;
    if (m.kind === "smash") special = "King Smash";
    if (m.kind === "teleport") special = "Horse teleport";
  }
  return { pieces: ps, captured, kingCaptured, special, nextId: id };
}

// src/engine/victory.ts
function checkVictory(mover, side, kingCaptured) {
  if (kingCaptured) return { winner: side, reason: "capture" };
  if (mover && mover.type === "King" && mover.row === THRONE[0] && mover.col === THRONE[1]) return { winner: side, reason: "throne" };
  return null;
}

// src/engine/gameState.ts
function createGame() {
  const { pieces, nextId } = createInitialPieces();
  return {
    pieces,
    nextId,
    turn: "W",
    charges: { W: INITIAL_CHARGES, B: INITIAL_CHARGES },
    kingMoved: { W: false, B: false },
    history: [],
    winner: null,
    winReason: null
  };
}
function applyMove(s, m) {
  if (s.winner) return s;
  const piece = s.pieces.find((p) => p.id === m.pieceId);
  if (!piece || piece.side !== s.turn) return s;
  const ok = legalMoves(s, piece).some((x) => x.row === m.row && x.col === m.col && x.kind === m.kind && x.dir === m.dir);
  if (!ok) return s;
  return applyValidatedMove(s, m, true);
}
function applyValidatedMove(s, m, record = true) {
  const piece = s.pieces.find((p) => p.id === m.pieceId);
  const from = name(piece.row, piece.col);
  const before = s.charges[piece.side];
  const res = resolveMove(s.pieces, piece, m, s.nextId);
  const { charges, kingMoved } = nextCharges(s.charges, s.kingMoved, piece.side, piece.type === "King");
  const verdict = checkVictory(res.pieces.find((p) => p.id === piece.id), piece.side, res.kingCaptured);
  return {
    ...s,
    pieces: res.pieces,
    nextId: res.nextId,
    charges,
    kingMoved,
    turn: verdict ? s.turn : foe(s.turn),
    winner: verdict ? verdict.winner : null,
    winReason: verdict ? verdict.reason : null,
    history: record ? [
      ...s.history,
      {
        turn: s.history.length + 1,
        side: piece.side,
        piece: piece.type,
        from,
        to: name(m.row, m.col),
        captured: res.captured,
        special: res.special,
        chargesBefore: before,
        chargesAfter: charges[piece.side]
      }
    ] : s.history
  };
}

// src/engine/pieces.ts
var PIECE_TYPES = [
  "King",
  "Dog",
  "Elephant",
  "Bear",
  "Cheetah",
  "Lion",
  "Deer",
  "Rabbit",
  "Horse",
  "Pawn"
];
var ARMY = {
  King: 1,
  Dog: 2,
  Elephant: 2,
  Bear: 1,
  Cheetah: 2,
  Lion: 1,
  Deer: 1,
  Rabbit: 1,
  Horse: 1,
  Pawn: 10
};

// src/engine/position.ts
var SIDE_NAME = { W: "White", B: "Brown" };
var withIds = (pos) => pos.map((p, i) => ({ id: i + 1, ...p }));
function validatePlacement(pos) {
  const errors = [];
  const seen = /* @__PURE__ */ new Set();
  const count = { W: {}, B: {} };
  for (const p of pos) {
    if (!PIECE_TYPES.includes(p.type) || p.side !== "W" && p.side !== "B") {
      errors.push("Unknown piece.");
      continue;
    }
    if (!inBoard(p.row, p.col)) {
      errors.push("A piece is outside the board.");
      continue;
    }
    const key2 = p.row * SIZE + p.col;
    if (seen.has(key2)) errors.push(`Two pieces share ${name(p.row, p.col)}.`);
    seen.add(key2);
    count[p.side][p.type] = (count[p.side][p.type] ?? 0) + 1;
    if (p.type === "King") {
      if (!isRoad(p.row, p.col)) errors.push("A King can only stand on the grey King Road.");
      else if (p.row === THRONE[0] && p.col === THRONE[1]) errors.push("A King cannot start on the Throne (F6).");
    }
  }
  for (const side of ["W", "B"])
    for (const t of PIECE_TYPES)
      if ((count[side][t] ?? 0) > ARMY[t]) errors.push(`${SIDE_NAME[side]} has no more ${t} to place (limit ${ARMY[t]}).`);
  return errors;
}
function validateForMatch(pos) {
  const errors = validatePlacement(pos);
  for (const side of ["W", "B"]) {
    const kings = pos.filter((p) => p.side === side && p.type === "King").length;
    if (kings === 0) errors.push(`${SIDE_NAME[side]} needs a King.`);
  }
  return errors;
}
function buildGame(pos, first) {
  const pieces = withIds(pos);
  return {
    pieces,
    nextId: pieces.length + 1,
    turn: first,
    charges: { W: INITIAL_CHARGES, B: INITIAL_CHARGES },
    kingMoved: { W: false, B: false },
    history: [],
    winner: null,
    winReason: null
  };
}
function parsePositionLike(x) {
  if (!Array.isArray(x) || x.length > 44) return null;
  const out = [];
  for (const p of x) {
    if (!p || typeof p !== "object") return null;
    const q = p;
    if (!PIECE_TYPES.includes(q.type) || q.side !== "W" && q.side !== "B") return null;
    if (!Number.isInteger(q.row) || !Number.isInteger(q.col)) return null;
    out.push({ type: q.type, side: q.side, row: q.row, col: q.col });
  }
  return validatePlacement(out).length ? null : out;
}

// src/online/roomLogic.ts
var PRESENCE_MS = 25e3;
var SEEN_THROTTLE_MS = 5e3;
var SN = { W: "White", B: "Brown" };
var foe2 = (s) => s === "W" ? "B" : "W";
var isOver = (r) => !!(r.state.winner || r.resigned || r.flagged);
var isFull = (r) => r.everSeated.W && r.everSeated.B;
var roleOf = (r, token) => typeof token === "string" && token ? r.seats.W === token ? "W" : r.seats.B === token ? "B" : "spectator" : "spectator";
function createRoom(code, color, minutes, position, first, token, now) {
  if (!TIME_CONTROLS.includes(minutes)) return { error: "Choose one of the listed time controls." };
  let state = createGame();
  let start = null;
  if (position !== void 0) {
    const pos = parsePositionLike(position);
    if (!pos || validateForMatch(pos).length) return { error: "That custom setup is not valid." };
    const f = first === "B" ? "B" : "W";
    state = buildGame(pos, f);
    start = { position: pos, first: f };
  }
  const ms = minutes * 6e4;
  return {
    code,
    v: 1,
    minutes,
    state,
    start,
    seats: { W: color === "W" ? token : null, B: color === "B" ? token : null },
    everSeated: { W: color === "W", B: color === "B" },
    resigned: null,
    flagged: null,
    rematch: { W: false, B: false },
    remaining: { W: ms, B: ms },
    running: null,
    since: now,
    seen: { W: color === "W" ? now : 0, B: color === "B" ? now : 0 },
    created: now
  };
}
function timeLeft(r, side, now) {
  return Math.max(0, r.remaining[side] - (r.running === side ? now - r.since : 0));
}
function settle(r, now) {
  if (!r.running || isOver(r) || timeLeft(r, r.running, now) > 0) return r;
  return { ...r, v: r.v + 1, flagged: r.running, remaining: { ...r.remaining, [r.running]: 0 }, running: null, since: now };
}
function touch(r, role, now) {
  if (role === "spectator" || now - r.seen[role] < SEEN_THROTTLE_MS) return r;
  return { ...r, seen: { ...r.seen, [role]: now } };
}
var startClock = (r, now) => r.minutes > 0 && !isOver(r) ? { ...r, running: r.state.turn, since: now } : { ...r, running: null, since: now };
function join(r, token, now, mkToken) {
  const role = roleOf(r, token);
  if (role !== "spectator") return { room: touch(r, role, now), role, token };
  const free = ["W", "B"].find((s) => r.seats[s] === null);
  if (!free) return { room: r, role: "spectator", token: null };
  const t = mkToken();
  let room = {
    ...r,
    v: r.v + 1,
    seats: { ...r.seats, [free]: t },
    everSeated: { ...r.everSeated, [free]: true },
    seen: { ...r.seen, [free]: now }
  };
  if (isFull(room)) room = startClock(room, now);
  return { room, role: free, token: t };
}
var spend = (r, side, now) => r.running === side ? { ...r.remaining, [side]: Math.max(0, r.remaining[side] - (now - r.since)) } : r.remaining;
function move(r0, role, rawMove, ply, now) {
  const r = settle(r0, now);
  if (role === "spectator") return { room: r, error: "Spectators cannot move." };
  if (r.flagged) return { room: r, error: `${SN[r.flagged]} ran out of time.` };
  if (isOver(r)) return { room: r, error: "This game is over." };
  if (!isFull(r)) return { room: r, error: "Wait for your opponent to join." };
  if (r.state.turn !== role) return { room: r, error: "It is not your turn." };
  if (ply !== r.state.history.length) return { room: r, error: "Your screen was out of date. Try again.", stale: true };
  const mv2 = parseMove(rawMove);
  if (!mv2) return { room: r, error: "That move is malformed." };
  const next = applyMove(r.state, mv2);
  if (next === r.state) return { room: r, error: "That move is not legal." };
  const remaining = spend(r, role, now);
  const over = !!next.winner;
  return {
    room: {
      ...r,
      v: r.v + 1,
      state: next,
      remaining,
      rematch: { W: false, B: false },
      running: r.minutes > 0 && !over ? foe2(role) : null,
      since: now
    }
  };
}
function resign(r0, role, now) {
  const r = settle(r0, now);
  if (role === "spectator" || isOver(r)) return { room: r };
  return { room: { ...r, v: r.v + 1, resigned: role, remaining: spend(r, role, now), running: null, since: now } };
}
function rematch(r0, role, now) {
  const r = settle(r0, now);
  if (role === "spectator") return { room: r };
  if (!isOver(r)) return { room: r, error: "The game is not over yet." };
  const flags = { ...r.rematch, [role]: true };
  if (!(flags.W && flags.B)) return { room: { ...r, v: r.v + 1, rematch: flags } };
  const ms = r.minutes * 6e4;
  const fresh = {
    ...r,
    v: r.v + 1,
    seats: { W: r.seats.B, B: r.seats.W },
    seen: { W: r.seen.B, B: r.seen.W },
    state: r.start ? buildGame(r.start.position, r.start.first) : createGame(),
    resigned: null,
    flagged: null,
    rematch: { W: false, B: false },
    remaining: { W: ms, B: ms }
  };
  return { room: startClock(fresh, now) };
}
function metaOf(r, role, now) {
  return {
    role,
    version: r.v,
    connected: { W: now - r.seen.W < PRESENCE_MS, B: now - r.seen.B < PRESENCE_MS },
    full: isFull(r),
    resigned: r.resigned,
    flagged: r.flagged,
    rematch: r.rematch,
    clock: { minutes: r.minutes, remaining: { W: timeLeft(r, "W", now), B: timeLeft(r, "B", now) }, running: r.running },
    serverNow: now
  };
}
var viewOf = (r, role, now) => ({ ...metaOf(r, role, now), code: r.code, state: r.state });

// server/handler.ts
var TTL_SECONDS = 6 * 60 * 60;
var key = (code) => `board:room:${code}`;
var bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
var randomToken = () => [...bytes(16)].map((b) => b.toString(16).padStart(2, "0")).join("");
var randomCode = () => [...bytes(CODE_LENGTH)].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
var fail = (error, extra = {}) => ({ status: 200, res: { ok: false, error, ...extra } });
async function update(store, code, fn) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const raw = await store.get(key(code));
    if (!raw) return "gone";
    const room = JSON.parse(raw);
    const out = fn(room);
    if (out.room === room) return out;
    if (await store.cas(key(code), raw, JSON.stringify(out.room), TTL_SECONDS)) return out;
  }
  return "busy";
}
var GONE = "No game with that code. It may have ended or expired.";
async function handle(body, store, now = Date.now()) {
  if (!body || typeof body !== "object") return fail("Unreadable request.");
  const req = body;
  const op = req.op;
  if (op === "create") {
    const color = req.color === "B" ? "B" : req.color === "W" ? "W" : bytes(1)[0] % 2 ? "W" : "B";
    for (let i = 0; i < 10; i++) {
      const code2 = randomCode();
      const token2 = randomToken();
      const room = createRoom(code2, color, Number(req.minutes), req.position, req.first, token2, now);
      if ("error" in room) return fail(room.error);
      if (await store.cas(key(code2), null, JSON.stringify(room), TTL_SECONDS)) return { status: 200, res: { ok: true, token: token2, view: viewOf(room, color, now) } };
    }
    return fail("Could not create a room. Try again.");
  }
  if (!isCode(req.code)) return fail("That room code is not valid.");
  const code = req.code;
  const token = typeof req.token === "string" ? req.token : "";
  if (op === "join") {
    const out = await update(store, code, (r0) => {
      const r = settle(r0, now);
      const j = join(r, token, now, randomToken);
      return { room: j.room, role: j.role, token: j.token };
    });
    if (out === "gone") return fail(GONE, { gone: true });
    if (out === "busy") return fail("The server is busy. Try again.");
    return { status: 200, res: { ok: true, token: out.token, view: viewOf(out.room, out.role, now) } };
  }
  if (op === "poll") {
    const out = await update(store, code, (r0) => {
      const role = roleOf(r0, token);
      return { room: touch(settle(r0, now), role, now), role };
    });
    if (out === "gone") return fail(GONE, { gone: true });
    if (out === "busy") return fail("The server is busy. Try again.");
    if (req.since === out.room.v) return { status: 200, res: { ok: true, unchanged: true, meta: metaOf(out.room, out.role, now) } };
    return { status: 200, res: { ok: true, view: viewOf(out.room, out.role, now) } };
  }
  if (op === "move" || op === "resign" || op === "rematch") {
    const out = await update(store, code, (r0) => {
      const role = roleOf(r0, token);
      if (role === "spectator") return { room: r0, role, error: "You are not seated in this game." };
      const r = op === "move" ? move(r0, role, req.move, req.ply, now) : op === "resign" ? resign(r0, role, now) : rematch(r0, role, now);
      return { ...r, role };
    });
    if (out === "gone") return fail(GONE, { gone: true });
    if (out === "busy") return fail("The server is busy. Try again.");
    if (out.error) return fail(out.error, { stale: out.stale });
    return { status: 200, res: { ok: true, view: viewOf(out.room, out.role, now) } };
  }
  return fail("Unknown request.");
}

// server/store.ts
var MemoryStore = class {
  m = /* @__PURE__ */ new Map();
  read(key2) {
    const e = this.m.get(key2);
    if (!e || e.exp < Date.now()) {
      this.m.delete(key2);
      return null;
    }
    return e.v;
  }
  async get(key2) {
    await Promise.resolve();
    return this.read(key2);
  }
  /** Compare and set in one step, like Redis running the script (no gap for another request to slip in). */
  async cas(key2, old, next, ttl) {
    await Promise.resolve();
    if (this.read(key2) !== old) return false;
    this.m.set(key2, { v: next, exp: Date.now() + ttl * 1e3 });
    return true;
  }
};
var CAS_SCRIPT = "local cur = redis.call('GET', KEYS[1]) if (cur == false and ARGV[1] == '') or cur == ARGV[1] then redis.call('SET', KEYS[1], ARGV[2], 'EX', tonumber(ARGV[3])) return 1 end return 0";
var UpstashStore = class {
  constructor(url, token, doFetch = fetch) {
    this.url = url;
    this.token = token;
    this.doFetch = doFetch;
  }
  url;
  token;
  doFetch;
  async cmd(args) {
    const r = await this.doFetch(this.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${this.token}`, "content-type": "application/json" },
      body: JSON.stringify(args)
    });
    if (!r.ok) throw new Error(`Store answered ${r.status}`);
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return j.result;
  }
  async get(key2) {
    const v = await this.cmd(["GET", key2]);
    return typeof v === "string" ? v : null;
  }
  async cas(key2, old, next, ttl) {
    return Number(await this.cmd(["EVAL", CAS_SCRIPT, "1", key2, old ?? "", next, String(ttl)])) === 1;
  }
};
function storeFromEnv(env2, fallback = () => new MemoryStore()) {
  const url = env2.UPSTASH_REDIS_REST_URL ?? env2.KV_REST_API_URL;
  const token = env2.UPSTASH_REDIS_REST_TOKEN ?? env2.KV_REST_API_TOKEN;
  if (url && token) return { store: new UpstashStore(url, token), kind: "upstash" };
  if (env2.VERCEL) return { store: null, kind: "missing" };
  return { store: fallback(), kind: "memory" };
}

// server/vercel.ts
var MAX_BODY = 64 * 1024;
var cached = null;
var env = () => cached ??= storeFromEnv(process.env);
function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  res.setHeader("cache-control", "no-store");
  res.end(JSON.stringify(body));
}
async function readBody(req) {
  if (req.body !== void 0 && req.body !== null) return typeof req.body === "string" ? JSON.parse(req.body) : req.body;
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > MAX_BODY) throw new Error("too large");
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
async function handler(req, res) {
  try {
    const { store, kind } = env();
    if (req.method === "GET") {
      send(res, 200, { ok: true, storage: kind, ready: kind !== "missing" });
      return;
    }
    if (req.method !== "POST") {
      send(res, 405, { ok: false, error: "Use POST." });
      return;
    }
    if (!store) {
      send(res, 200, { ok: false, error: "Online play is not set up yet: connect an Upstash Redis database to this project (see the README)." });
      return;
    }
    let body;
    try {
      body = await readBody(req);
    } catch {
      send(res, 400, { ok: false, error: "Unreadable request." });
      return;
    }
    const out = await handle(body, store);
    send(res, out.status, out.res);
  } catch (e) {
    send(res, 500, { ok: false, error: "The game server had a problem. Try again." });
    console.error(e);
  }
}
export {
  handler as default
};
