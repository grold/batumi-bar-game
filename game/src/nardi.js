// Simplified pub nardi for Booth #1.
// Long-nardi inspired: no hitting, blocked points, race to bear off.

export const NARDI_POINTS = 12;
export const NARDI_CHECKERS = 5;

function clonePoints(points) {
  return points.map((p) => ({ owner: p.owner, count: p.count }));
}

export function createNardiGame() {
  const points = Array.from({ length: NARDI_POINTS }, () => ({ owner: null, count: 0 }));
  points[0] = { owner: 'p', count: NARDI_CHECKERS };
  points[NARDI_POINTS - 1] = { owner: 'a', count: NARDI_CHECKERS };
  return {
    points,
    playerOff: 0,
    aiOff: 0,
    turn: 'p',
    dice: [],
    rolled: [0, 0],
    winner: null,
  };
}

export function cloneNardiGame(game) {
  return {
    points: clonePoints(game.points),
    playerOff: game.playerOff,
    aiOff: game.aiOff,
    turn: game.turn,
    dice: [...game.dice],
    rolled: [...game.rolled],
    winner: game.winner,
  };
}

export function rollNardiDice(rng = Math.random) {
  const a = 1 + Math.floor(rng() * 6);
  const b = 1 + Math.floor(rng() * 6);
  return [a, b];
}

export function expandNardiDice(rolled) {
  const [a, b] = rolled;
  if (a === b) return [a, a, a, a];
  return [a, b];
}

function dirOf(owner) {
  return owner === 'p' ? 1 : -1;
}

function offCount(game, owner) {
  return owner === 'p' ? game.playerOff : game.aiOff;
}

function allHome(game, owner) {
  if (offCount(game, owner) >= NARDI_CHECKERS) return true;
  for (let i = 0; i < NARDI_POINTS; i++) {
    const p = game.points[i];
    if (p.owner !== owner || p.count <= 0) continue;
    if (owner === 'p' && i < 6) return false;
    if (owner === 'a' && i > 5) return false;
  }
  return true;
}

function canBearOff(game, owner, from, die) {
  if (!allHome(game, owner)) return false;
  const dest = from + dirOf(owner) * die;
  if (owner === 'p') {
    if (dest === NARDI_POINTS) return true;
    if (dest > NARDI_POINTS) {
      for (let i = 6; i < from; i++) {
        if (game.points[i].owner === 'p' && game.points[i].count > 0) return false;
      }
      return true;
    }
    return false;
  }
  if (dest === -1) return true;
  if (dest < -1) {
    for (let i = from + 1; i <= 5; i++) {
      if (game.points[i].owner === 'a' && game.points[i].count > 0) return false;
    }
    return true;
  }
  return false;
}

export function nardiLegalMoves(game, owner = game.turn) {
  if (!game || game.winner) return [];
  const dice = [...new Set(game.dice)];
  const moves = [];
  for (let from = 0; from < NARDI_POINTS; from++) {
    const stack = game.points[from];
    if (stack.owner !== owner || stack.count <= 0) continue;
    for (const die of dice) {
      if (!game.dice.includes(die)) continue;
      if (canBearOff(game, owner, from, die)) {
        moves.push({ from, die, to: owner === 'p' ? NARDI_POINTS : -1, bearOff: true });
        continue;
      }
      const to = from + dirOf(owner) * die;
      if (to < 0 || to >= NARDI_POINTS) continue;
      const dest = game.points[to];
      if (dest.count > 0 && dest.owner !== owner) continue;
      moves.push({ from, die, to, bearOff: false });
    }
  }
  return moves;
}

function applyMoveUnchecked(game, move, owner) {
  const next = cloneNardiGame(game);
  const src = next.points[move.from];
  src.count -= 1;
  if (src.count <= 0) {
    src.owner = null;
    src.count = 0;
  }
  if (move.bearOff) {
    if (owner === 'p') next.playerOff += 1;
    else next.aiOff += 1;
  } else {
    const dest = next.points[move.to];
    dest.owner = owner;
    dest.count += 1;
  }
  const idx = next.dice.indexOf(move.die);
  if (idx >= 0) next.dice.splice(idx, 1);
  if (next.playerOff >= NARDI_CHECKERS) next.winner = 'p';
  if (next.aiOff >= NARDI_CHECKERS) next.winner = 'a';
  return next;
}

export function nardiPlayableCount(game, owner = game.turn) {
  const moves = nardiLegalMoves(game, owner);
  if (!moves.length) return 0;
  let best = 1;
  for (const move of moves) {
    const next = applyMoveUnchecked(game, move, owner);
    best = Math.max(best, 1 + nardiPlayableCount(next, owner));
    if (best >= game.dice.length) return game.dice.length;
  }
  return best;
}

export function nardiFilteredMoves(game, owner = game.turn) {
  const moves = nardiLegalMoves(game, owner);
  if (moves.length <= 1) return moves;
  const maxPlay = nardiPlayableCount(game, owner);
  return moves.filter((move) => {
    const next = applyMoveUnchecked(game, move, owner);
    return 1 + nardiPlayableCount(next, owner) >= maxPlay;
  });
}

export function applyNardiMove(game, move, owner = game.turn) {
  const legal = nardiFilteredMoves(game, owner);
  const ok = legal.find(
    (m) => m.from === move.from && m.die === move.die && Boolean(m.bearOff) === Boolean(move.bearOff)
  );
  if (!ok) return null;
  return applyMoveUnchecked(game, ok, owner);
}

export function startNardiTurn(game, rolled, owner = game.turn) {
  const next = cloneNardiGame(game);
  next.turn = owner;
  next.rolled = [...rolled];
  next.dice = expandNardiDice(rolled);
  if (!nardiLegalMoves(next, owner).length) {
    next.dice = [];
  }
  return next;
}

export function finishNardiTurn(game) {
  const next = cloneNardiGame(game);
  next.dice = [];
  next.turn = next.turn === 'p' ? 'a' : 'p';
  return next;
}

export function chooseNardiAiMove(game, rng = Math.random) {
  const moves = nardiFilteredMoves(game, 'a');
  if (!moves.length) return null;
  const scored = moves.map((move) => {
    let score = move.bearOff ? 40 : 0;
    score += (NARDI_POINTS - 1 - move.to) * 0.4;
    if (!move.bearOff && game.points[move.to].count === 0) score += 1.5;
    score += rng() * 1.2;
    return { move, score };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored[0].move;
}

export function nardiPayout(won, bet) {
  const stake = Math.max(1, Math.round(Number(bet) || 10));
  if (won) {
    return { payout: stake, respectDelta: 8 + Math.round(stake / 5) };
  }
  return { payout: -stake, respectDelta: -2 };
}
