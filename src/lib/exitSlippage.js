/**
 * Exit rules of the books whose stop is a fixed number of points above entry.
 * Same values as STOP_ADD / TARGET_KEEP in Strategy_Engine_Module `*_models.py`; change both together.
 * Books with percentage or signal-based stops are left out, so they show no slippage.
 */
const TARGET_KEEP = 0.4;
const NIFTY_BOOKS = /^NF_(PEN_12|TGT_PEN12|TR_PEN_12|MSBPEN12|S90)/;
const SENSEX_BOOKS = /^SN_(PEN_12|TGT_PEN12|TR_PEN12|275)/;
const SENSEX_MSB = /^SN_MSBPEN12/;
// Sensex MSB sells one leg near 275 (stop +100) and one near 140 (stop +80). This is the midpoint.
const SENSEX_MSB_RICH_ENTRY = 207.5;

function stopAdd(strategyId, entry) {
  if (NIFTY_BOOKS.test(strategyId)) return 30;
  if (SENSEX_BOOKS.test(strategyId)) return 100;
  if (SENSEX_MSB.test(strategyId)) return entry >= SENSEX_MSB_RICH_ENTRY ? 100 : 80;
  return null;
}

/**
 * Broker fill of a short leg against the price its LegSL, MateSL or LegTarget should have exited at.
 * Negative = filled worse than the rule price. `percent` is of the rule price. Null when the rule price is not known (hedges, other exits).
 */
export function computeExitSlippage(trade) {
  if (String(trade?.position_side || '').toUpperCase() !== 'SELL') return null;
  const entry = Number(trade.entry_avg_price);
  const actual = Number(trade.fill_price);
  if (!(entry > 0) || !(actual > 0)) return null;

  const add = stopAdd(String(trade.strategy_id || ''), entry);
  if (add == null) return null;
  const expected = { LegSL: entry + add, MateSL: entry, LegTarget: entry * TARGET_KEEP }[trade.exit_type];
  if (expected == null) return null;

  const points = expected - actual;
  return { expected, actual, points, percent: (points / expected) * 100 };
}
