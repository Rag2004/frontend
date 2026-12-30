import { NIFTY_SCRIP, SENSEX_SCRIP, resolveUnderlyingScrip } from './indexFilter.js';

/** Exchange contract sizes. Same values as RMS `underlying_multiplier.py`. */
export const LOT_SIZE_BY_SCRIP = { [NIFTY_SCRIP]: 65, [SENSEX_SCRIP]: 20 };

const emptyLeg = () => ({ qty: 0, points: 0, rupees: 0 });
const emptySide = () => ({ sold: emptyLeg(), hedge: emptyLeg() });

const addLegs = (a, b) => ({
  qty: a.qty + b.qty,
  points: a.points == null || b.points == null ? null : a.points + b.points,
  rupees: a.rupees + b.rupees,
});

const withNet = ({ sold, hedge }) => ({
  sold,
  hedge,
  net: {
    points: sold.points == null || hedge.points == null ? null : sold.points - hedge.points,
    rupees: sold.rupees - hedge.rupees,
  },
});

/**
 * Entry premium of open option positions, split by CE / PE and sold / hedge.
 *
 * points = price x lots (lot size not multiplied in), rupees = price x quantity.
 * SELL legs are sold premium and BUY legs are hedges. `leg_role` is not used because
 * its values differ between strategies. Points are null when a leg's index is unknown.
 */
export function computePremiumTotals(positions, strategyUnderlyingById) {
  const sides = { PE: emptySide(), CE: emptySide() };
  for (const pos of positions || []) {
    const side = sides[pos.option_type];
    const leg = pos.side === 'SELL' ? side?.sold : pos.side === 'BUY' ? side?.hedge : null;
    const qty = Math.abs(Number(pos.quantity) || 0);
    if (!leg || !qty) continue;
    const rupees = (Number(pos.avg_price) || 0) * qty;
    const lotSize = LOT_SIZE_BY_SCRIP[resolveUnderlyingScrip(pos.strategy_id, strategyUnderlyingById)];
    leg.qty += qty;
    leg.rupees += rupees;
    leg.points = lotSize && leg.points != null ? leg.points + rupees / lotSize : null;
  }
  return {
    PE: withNet(sides.PE),
    CE: withNet(sides.CE),
    total: withNet({
      sold: addLegs(sides.PE.sold, sides.CE.sold),
      hedge: addLegs(sides.PE.hedge, sides.CE.hedge),
    }),
  };
}
