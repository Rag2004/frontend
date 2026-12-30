import { NIFTY_SCRIP, SENSEX_SCRIP, resolveUnderlyingScrip } from './indexFilter.js';
import { LOT_SIZE_BY_SCRIP } from './premiumTotals.js';

const STRIKE_STEP = { [NIFTY_SCRIP]: 50, [SENSEX_SCRIP]: 100 };
/** Past this many rows the ladder shows only the strikes that are held. */
const MAX_LADDER_ROWS = 60;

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
    pct: pnl != null && cost > 0 ? (pnl / cost) * 100 : null,
    strategyIds: [...new Set(legs.map((l) => l.strategyId))],
  };
}

const sumPnl = (legs) => legs.reduce((sum, l) => sum + (l.pnl ?? 0), 0);

/**
 * Strike ladder for the legs of one index and expiry, highest strike first.
 * `spotIndex` is the row the spot line sits above (rows.length = below them all, null = no spot).
 */
export function buildStrikeMap(legs, spot) {
  if (!legs.length) return null;
  const step = STRIKE_STEP[legs[0].scrip];
  const held = [...new Set(legs.map((l) => l.strike))];
  const min = Math.min(...held);
  const max = Math.max(...held);
  const strikes = new Set(held);
  if ((max - min) / step < MAX_LADDER_ROWS) {
    for (let k = Math.ceil(min / step) * step; k < max; k += step) strikes.add(k);
  }

  const cell = (strike, optionType) =>
    ['SELL', 'BUY']
      .map((side) => legs.filter((l) => l.strike === strike && l.optionType === optionType && l.side === side))
      .filter((group) => group.length)
      .map(combine);
  const rows = [...strikes]
    .sort((a, b) => b - a)
    .map((strike) => ({ strike, CE: cell(strike, 'CE'), PE: cell(strike, 'PE') }));

  let spotIndex = null;
  if (spot > 0) {
    const below = rows.findIndex((r) => r.strike <= spot);
    spotIndex = below === -1 ? rows.length : below;
  }
  return {
    rows,
    spotIndex,
    pnl: {
      total: sumPnl(legs),
      CE: sumPnl(legs.filter((l) => l.optionType === 'CE')),
      PE: sumPnl(legs.filter((l) => l.optionType === 'PE')),
    },
    unpriced: legs.filter((l) => l.pnl == null).length,
  };
}

/** Heat class for gain or loss as a % of the average fill. */
export function heatClass(pct) {
  if (pct == null) return 'strike-heat--none';
  const size = Math.abs(pct);
  const level = size < 10 ? 1 : size < 25 ? 2 : 3;
  return `strike-heat--${pct >= 0 ? 'up' : 'down'}${level}`;
}
