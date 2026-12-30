import { NIFTY_SCRIP, SENSEX_SCRIP, resolveUnderlyingScrip } from './indexFilter.js';
import { LOT_SIZE_BY_SCRIP } from './premiumTotals.js';

const STRIKE_STEP = { [NIFTY_SCRIP]: 50, [SENSEX_SCRIP]: 100 };
/** Past this many strikes the empty ones stay folded, even when all strikes are asked for. */
const MAX_LADDER_STRIKES = 400;

/** Price now, worked back from the live PnL the positions API sends. Null until a leg is priced. */
function priceNow({ side, avg, qty, pnl }) {
  if (pnl == null) return null;
  return side === 'BUY' ? avg + pnl / qty : avg - pnl / qty;
}

/** Open option legs that belong on a strike ladder, with their index and expiry resolved. */
export function toStrikeLegs(positions, strategyUnderlyingById) {
  const legs = [];
  for (const p of positions || []) {
    const strike = Number(p.strike);
    const qty = Math.abs(Number(p.quantity) || 0);
    const scrip = Number(p.underlying_scrip) || resolveUnderlyingScrip(p.strategy_id, strategyUnderlyingById);
    if (!STRIKE_STEP[scrip] || !(strike > 0) || !qty) continue;
    if (p.option_type !== 'CE' && p.option_type !== 'PE') continue;
    if (p.side !== 'SELL' && p.side !== 'BUY') continue;
    const pnl = p.unrealized_pnl == null || p.unrealized_pnl === '' ? null : Number(p.unrealized_pnl);
    legs.push({
      strategyId: p.strategy_id,
      scrip,
      expiry: String(p.expiry || '').slice(0, 10),
      strike,
      optionType: p.option_type,
      side: p.side,
      qty,
      avg: Number(p.avg_price) || 0,
      pnl: Number.isFinite(pnl) ? pnl : null,
    });
  }
  return legs;
}

const sumPnl = (legs) => legs.reduce((sum, l) => sum + (l.pnl ?? 0), 0);

/**
 * Gain or loss as a % of the fill value: a sold leg gains as its price falls, a bought leg as it rises.
 * Legs without a live price are left out of both sides. Null when none is priced.
 */
function pctOfFill(legs) {
  const priced = legs.filter((l) => l.pnl != null);
  const cost = priced.reduce((sum, l) => sum + l.avg * l.qty, 0);
  return cost > 0 ? (sumPnl(priced) / cost) * 100 : null;
}

/** Legs on one contract and one side. Sold and bought legs are never averaged together. */
function combine(legs) {
  const { scrip, side } = legs[0];
  const qty = legs.reduce((sum, l) => sum + l.qty, 0);
  const cost = legs.reduce((sum, l) => sum + l.avg * l.qty, 0);
  const priced = legs.find((l) => l.pnl != null);
  const now = priced ? priceNow(priced) : null;
  const pnl = legs.every((l) => l.pnl != null) ? legs.reduce((sum, l) => sum + l.pnl, 0) : null;
  return {
    side,
    qty,
    lots: qty / LOT_SIZE_BY_SCRIP[scrip],
    avg: cost / qty,
    now,
    pnl,
    pct: pctOfFill(legs),
    strategyIds: [...new Set(legs.map((l) => l.strategyId))],
  };
}


/**
 * Strike chain for the legs of one index and expiry, lowest strike first.
 *
 * Rows are `held` (one per sold / bought leg), `empty` (a strike with no position) or
 * `gap` (a run of empty strikes folded from `strike` to `strikeTo`).
 * `spotIndex` is the row the spot line sits above (rows.length = below them all, null = no spot).
 */
export function buildStrikeMap(legs, spot, { showAll = false } = {}) {
  if (!legs.length) return null;
  const step = STRIKE_STEP[legs[0].scrip];
  const held = new Set(legs.map((l) => l.strike));
  const min = Math.min(...held);
  const max = Math.max(...held);
  const strikes = new Set(held);
  for (let k = Math.ceil(min / step) * step; k < max; k += step) strikes.add(k);
  const unfold = showAll && strikes.size <= MAX_LADDER_STRIKES;

  const cell = (strike, optionType) =>
    ['SELL', 'BUY']
      .map((side) => legs.filter((l) => l.strike === strike && l.optionType === optionType && l.side === side))
      .filter((group) => group.length)
      .map(combine);

  const rows = [];
  let spotIndex = null;
  let gap = null;
  for (const strike of [...strikes].sort((a, b) => a - b)) {
    if (spot > 0 && spotIndex == null && strike > spot) {
      spotIndex = rows.length;
      gap = null;
    }
    if (held.has(strike)) {
      const CE = cell(strike, 'CE');
      const PE = cell(strike, 'PE');
      for (let i = 0; i < Math.max(CE.length, PE.length); i++) {
        rows.push({ kind: 'held', key: `${strike}-${i}`, strike, repeat: i > 0, CE: CE[i] ?? null, PE: PE[i] ?? null });
      }
      gap = null;
    } else if (unfold) {
      rows.push({ kind: 'empty', key: `${strike}`, strike, CE: null, PE: null });
    } else if (gap) {
      gap.strikeTo = strike;
    } else {
      gap = { kind: 'gap', key: `${strike}`, strike, strikeTo: strike, CE: null, PE: null };
      rows.push(gap);
    }
  }
  if (spot > 0 && spotIndex == null) spotIndex = rows.length;

  return {
    rows,
    spotIndex,
    maxPnl: Math.max(0, ...rows.flatMap((r) => [r.CE, r.PE]).map((l) => Math.abs(l?.pnl ?? 0))),
    pnl: {
      total: sumPnl(legs),
      CE: sumPnl(legs.filter((l) => l.optionType === 'CE')),
      PE: sumPnl(legs.filter((l) => l.optionType === 'PE')),
    },
    sides: ['SELL', 'BUY']
      .map((side) => ({ side, legs: legs.filter((l) => l.side === side) }))
      .filter((s) => s.legs.length)
      .map((s) => ({ side: s.side, pnl: sumPnl(s.legs), pct: pctOfFill(s.legs) })),
    unpriced: legs.filter((l) => l.pnl == null).length,
  };
}
