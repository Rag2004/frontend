import { resolveUnderlyingScrip } from './indexFilter.js';
import { LOT_SIZE_BY_SCRIP } from './premiumTotals.js';

/** Price now, worked back from the live PnL the positions API sends. Null until a leg is priced. */
function priceNow({ side, avg, qty, pnl }) {
  if (pnl == null) return null;
  return side === 'BUY' ? avg + pnl / qty : avg - pnl / qty;
}

/** Open option legs that belong on the strike chain, with their index and expiry resolved. */
export function toStrikeLegs(positions, strategyUnderlyingById) {
  const legs = [];
  for (const p of positions || []) {
    const strike = Number(p.strike);
    const qty = Math.abs(Number(p.quantity) || 0);
    const scrip = Number(p.underlying_scrip) || resolveUnderlyingScrip(p.strategy_id, strategyUnderlyingById);
    if (!LOT_SIZE_BY_SCRIP[scrip] || !(strike > 0) || !qty) continue;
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

/** The sold leg on one side that spot reaches first, and how far spot is from it (negative = in the money). */
function nearestSold(legs, optionType, spot) {
  const strikes = legs.filter((l) => l.side === 'SELL' && l.optionType === optionType).map((l) => l.strike);
  if (!strikes.length || !(spot > 0)) return null;
  const strike = optionType === 'CE' ? Math.min(...strikes) : Math.max(...strikes);
  return { strike, away: optionType === 'CE' ? strike - spot : spot - strike };
}

/**
 * Strike chain for the legs of one index and expiry: held strikes only, lowest first.
 *
 * A strike with both a sold and a bought leg on one side takes two rows, the second marked `repeat`.
 * `spotIndex` is the row the spot line sits above (rows.length = below them all, null = no spot).
 */
export function buildStrikeMap(legs, spot) {
  if (!legs.length) return null;
  const cell = (strike, optionType) =>
    ['SELL', 'BUY']
      .map((side) => legs.filter((l) => l.strike === strike && l.optionType === optionType && l.side === side))
      .filter((group) => group.length)
      .map(combine);

  const rows = [];
  let spotIndex = null;
  for (const strike of [...new Set(legs.map((l) => l.strike))].sort((a, b) => a - b)) {
    if (spot > 0 && spotIndex == null && strike > spot) spotIndex = rows.length;
    const CE = cell(strike, 'CE');
    const PE = cell(strike, 'PE');
    for (let i = 0; i < Math.max(CE.length, PE.length); i++) {
      rows.push({ key: `${strike}-${i}`, strike, repeat: i > 0, CE: CE[i] ?? null, PE: PE[i] ?? null });
    }
  }
  if (spot > 0 && spotIndex == null) spotIndex = rows.length;

  return {
    rows,
    spotIndex,
    nearestSold: { CE: nearestSold(legs, 'CE', spot), PE: nearestSold(legs, 'PE', spot) },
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
