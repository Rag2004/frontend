import { NIFTY_SCRIP, SENSEX_SCRIP, resolveUnderlyingScrip } from './indexFilter';
import { LOT_SIZE_BY_SCRIP } from './premiumTotals';

export const SPREAD_INDEXES = [
  { scrip: NIFTY_SCRIP, name: 'Nifty', costKey: 'spread_margin_nifty' },
  { scrip: SENSEX_SCRIP, name: 'Sensex', costKey: 'spread_margin_sensex' },
];

const emptySide = () => ({ soldQty: 0, hedgeQty: 0, soldLots: 0, hedgeLots: 0, spreads: 0, unhedged: 0 });
const emptyBook = () => ({ CE: emptySide(), PE: emptySide(), spreads: 0, unhedged: 0 });

function addGroup(book, group) {
  const side = book[group.optionType];
  const soldLots = group.soldQty / group.lotSize;
  const hedgeLots = group.hedgeQty / group.lotSize;
  const spreads = Math.min(soldLots, hedgeLots);
  const unhedged = soldLots - spreads;
  side.soldQty += group.soldQty;
  side.hedgeQty += group.hedgeQty;
  side.soldLots += soldLots;
  side.hedgeLots += hedgeLots;
  side.spreads += spreads;
  side.unhedged += unhedged;
  book.spreads += spreads;
  book.unhedged += unhedged;
}

/** null when spreads exist but no cost has been entered. */
const marginFor = (spreads, cost) => (spreads === 0 ? 0 : cost > 0 ? spreads * cost : null);

/**
 * Spread counts, quantities and margin for the open option positions.
 *
 * One spread = 1 lot sold + 1 lot hedge in the same strategy, expiry and CE/PE side.
 * CE and PE spreads all count. Shorts without a hedge are reported as `unhedged` lots and
 * are not part of the margin. `total.margin` is null while any open index has no cost.
 *
 * @param {object[]} positions
 * @param {Record<string, number>} strategyUnderlyingById
 * @param {Record<string, number|null>} costs keyed by `costKey`
 */
export function computeSpreadMargin(positions, strategyUnderlyingById, costs) {
  const groups = new Map();
  const unknownStrategies = new Set();
  for (const pos of positions || []) {
    const qty = Math.abs(Number(pos.quantity) || 0);
    const isOption = pos.option_type === 'CE' || pos.option_type === 'PE';
    if (!qty || !isOption || (pos.side !== 'SELL' && pos.side !== 'BUY')) continue;
    const scrip = resolveUnderlyingScrip(pos.strategy_id, strategyUnderlyingById);
    const lotSize = LOT_SIZE_BY_SCRIP[scrip];
    if (!lotSize) {
      unknownStrategies.add(pos.strategy_id);
      continue;
    }
    const expiry = String(pos.expiry || '').slice(0, 10);
    const key = [pos.strategy_id, expiry, pos.option_type].join('|');
    let group = groups.get(key);
    if (!group) {
      group = { strategyId: pos.strategy_id, scrip, lotSize, optionType: pos.option_type, soldQty: 0, hedgeQty: 0 };
      groups.set(key, group);
    }
    if (pos.side === 'SELL') group.soldQty += qty;
    else group.hedgeQty += qty;
  }

  const byIndex = new Map();
  const byStrategy = new Map();
  for (const group of groups.values()) {
    if (!byIndex.has(group.scrip)) byIndex.set(group.scrip, emptyBook());
    if (!byStrategy.has(group.strategyId)) byStrategy.set(group.strategyId, { scrip: group.scrip, ...emptyBook() });
    addGroup(byIndex.get(group.scrip), group);
    addGroup(byStrategy.get(group.strategyId), group);
  }

  const costOf = (scrip) => Number(costs?.[SPREAD_INDEXES.find((i) => i.scrip === scrip).costKey]) || null;
  const indexes = SPREAD_INDEXES.filter(({ scrip }) => byIndex.has(scrip)).map((index) => {
    const book = byIndex.get(index.scrip);
    const cost = costOf(index.scrip);
    return { ...index, ...book, cost, margin: marginFor(book.spreads, cost) };
  });
  const strategies = [...byStrategy].map(([strategyId, book]) => ({
    strategyId,
    ...book,
    margin: marginFor(book.spreads, costOf(book.scrip)),
  }));

  return {
    indexes,
    strategies,
    unknownStrategies: [...unknownStrategies],
    total: {
      spreads: indexes.reduce((sum, i) => sum + i.spreads, 0),
      unhedged: indexes.reduce((sum, i) => sum + i.unhedged, 0),
      margin: indexes.some((i) => i.margin == null) ? null : indexes.reduce((sum, i) => sum + i.margin, 0),
    },
  };
}
