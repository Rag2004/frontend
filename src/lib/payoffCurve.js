const RANGE = 3000;
const STEP = 30;
const EPSILON = 1e-6;

/** P&L of one leg if the index expires at `price`. */
function legPnl({ strike, option_type, side, quantity, avg_price }, price) {
  const intrinsic = Math.max(0, option_type === 'CE' ? price - strike : strike - price);
  return (side === 'SELL' ? avg_price - intrinsic : intrinsic - avg_price) * quantity;
}

const pnlAt = (legs, price) => legs.reduce((sum, leg) => sum + legPnl(leg, price), 0);

/** The payoff is straight between strikes, so zero crossings can be solved exactly. */
function findBreakevens(knots, tailSlope) {
  const out = [];
  for (let i = 0; i < knots.length; i++) {
    const { price, pnl } = knots[i];
    const next = knots[i + 1];
    if (Math.abs(pnl) < EPSILON) {
      const flatBefore = i > 0 && Math.abs(knots[i - 1].pnl) < EPSILON;
      const flatAfter = next ? Math.abs(next.pnl) < EPSILON : tailSlope === 0;
      if (price > 0 && !(flatBefore && flatAfter)) out.push(price);
    } else if (next && Math.abs(next.pnl) >= EPSILON && pnl * next.pnl < 0) {
      out.push(price + ((next.price - price) * pnl) / (pnl - next.pnl));
    } else if (!next && pnl * tailSlope < 0) {
      out.push(price - pnl / tailSlope);
    }
  }
  return out;
}

/**
 * Payoff at expiry for option legs on one index.
 *
 * Max profit / loss and breakevens are solved at the strikes, not read off the chart points.
 * `maxProfit` is Infinity / `maxLoss` is -Infinity when uncovered calls leave them unlimited.
 */
export function computePayoff(positions, spot) {
  const legs = (positions || [])
    .filter((p) => p.strategy_id && Number(p.strike) > 0 && (p.option_type === 'CE' || p.option_type === 'PE'))
    .map((p) => ({
      ...p,
      strike: Number(p.strike),
      quantity: Math.abs(Number(p.quantity) || 0),
      avg_price: Number(p.avg_price) || 0,
    }));
  if (!legs.length || !(spot > 0)) return null;

  const byStrategy = new Map();
  for (const leg of legs) {
    if (!byStrategy.has(leg.strategy_id)) byStrategy.set(leg.strategy_id, []);
    byStrategy.get(leg.strategy_id).push(leg);
  }

  const strikes = [...new Set(legs.map((l) => l.strike))].sort((a, b) => a - b);
  const knots = [0, ...strikes].map((price) => ({ price, pnl: pnlAt(legs, price) }));
  const tailSlope = legs.reduce(
    (sum, l) => sum + (l.option_type === 'CE' ? (l.side === 'SELL' ? -l.quantity : l.quantity) : 0),
    0
  );
  const pnls = knots.map((k) => k.pnl);

  const min = Math.max(0, Math.min(spot - RANGE, strikes[0] - 500));
  const max = Math.max(spot + RANGE, strikes[strikes.length - 1] + 500);
  const prices = new Set([...strikes, spot, max]);
  for (let price = min; price < max; price += STEP) prices.add(price);
  const points = [...prices].sort((a, b) => a - b).map((price) => {
    const row = { price, combined: 0 };
    for (const [sid, own] of byStrategy) {
      const pnl = pnlAt(own, price);
      row[`strat_${sid}`] = Math.round(pnl);
      row.combined += pnl;
    }
    row.combined = Math.round(row.combined);
    return row;
  });

  return {
    points,
    domain: [min, max],
    maxProfit: tailSlope > 0 ? Infinity : Math.max(...pnls),
    maxLoss: tailSlope < 0 ? -Infinity : Math.min(...pnls),
    breakevens: findBreakevens(knots, tailSlope),
  };
}
