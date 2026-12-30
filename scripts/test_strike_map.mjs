import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStrikeMap, toStrikeLegs } from '../src/lib/strikeMap.js';

const pos = (over) => ({
  strategy_id: 'NF_A', underlying_scrip: 13, expiry: '2027-01-05', strike: 25000,
  option_type: 'CE', side: 'SELL', quantity: 65, avg_price: 100, unrealized_pnl: 0, ...over,
});
const map = (positions, spot = 0, options) => buildStrikeMap(toStrikeLegs(positions, {}), spot, options);
const label = (r) => (r.kind === 'gap' ? `${r.strike}-${r.strikeTo}` : r.strike);

test('combines strategies on one strike with a quantity-weighted average fill', () => {
  // price now is 90 for both legs
  const { rows } = map([
    pos({ quantity: 65, avg_price: 100, unrealized_pnl: 650 }),
    pos({ strategy_id: 'NF_B', quantity: 195, avg_price: 120, unrealized_pnl: 5850 }),
  ]);
  const leg = rows[0].CE;
  assert.equal(leg.lots, 4);
  assert.equal(leg.avg, 115);
  assert.equal(leg.now, 90);
  assert.equal(leg.pnl, 6500);
  assert.ok(Math.abs(leg.pct - (25 / 115) * 100) < 1e-9);
  assert.deepEqual(leg.strategyIds, ['NF_A', 'NF_B']);
});

test('works out price now for bought legs and keeps sold and bought apart', () => {
  const { rows, pnl } = map([
    pos({ avg_price: 100, unrealized_pnl: 1300 }),
    pos({ side: 'BUY', avg_price: 90, unrealized_pnl: -650 }),
  ]);
  assert.deepEqual(rows.map((r) => [r.strike, r.repeat, r.CE.side, r.CE.avg, r.CE.now]), [[25000, false, 'SELL', 100, 80], [25000, true, 'BUY', 90, 80]]);
  assert.equal(pnl.total, 650);
});

test('P&L % is signed by what the move means for the leg', () => {
  // same contract, fill 100, price now 75: the seller is up 25%, the buyer is down 25%
  const m = map([pos({ unrealized_pnl: 1625 }), pos({ side: 'BUY', unrealized_pnl: -1625 })]);
  assert.deepEqual(m.rows.map((r) => [r.CE.side, r.CE.now, r.CE.pct]), [['SELL', 75, 25], ['BUY', 75, -25]]);
  assert.deepEqual(m.sides.map((s) => [s.side, s.pct]), [['SELL', 25], ['BUY', -25]]);
});

test('lists strikes low to high, folding empty ones unless all are asked for', () => {
  const legs = [pos({ strike: 25000 }), pos({ strike: 24850, option_type: 'PE' })];
  assert.deepEqual(map(legs).rows.map(label), [24850, '24900-24950', 25000]);
  assert.deepEqual(map(legs, 0, { showAll: true }).rows.map(label), [24850, 24900, 24950, 25000]);
});

test('puts the spot line between strikes and never inside a folded run', () => {
  const legs = [pos({ strike: 25000 }), pos({ strike: 24800, option_type: 'PE' })];
  const mid = map(legs, 24912);
  assert.deepEqual(mid.rows.map(label), [24800, '24850-24900', '24950-24950', 25000]);
  assert.equal(mid.spotIndex, 2);
  assert.equal(map(legs, 24800).spotIndex, 1);
  assert.equal(map(legs, 24000).spotIndex, 0);
  assert.equal(map(legs, 26000).spotIndex, 3);
  assert.equal(map(legs, 0).spotIndex, null);
});

test('keeps a very wide chain folded', () => {
  const wide = [pos({ strike: 1000 }), pos({ strike: 28000 })];
  assert.equal(map(wide, 0, { showAll: true }).rows.length, 3);
});

test('row keys are unique and the bar scale follows the biggest leg', () => {
  const m = map([
    pos({ unrealized_pnl: 500 }), pos({ side: 'BUY', unrealized_pnl: -900 }),
    pos({ option_type: 'PE', unrealized_pnl: 100 }), pos({ strike: 25200, unrealized_pnl: 50 }),
  ], 25060);
  assert.equal(new Set(m.rows.map((r) => r.key)).size, m.rows.length);
  assert.equal(m.maxPnl, 900);
  assert.equal(m.rows[1].PE, null);
});

test('a leg without a live price is not counted as zero PnL', () => {
  const m = map([pos({ unrealized_pnl: null }), pos({ strike: 25050, unrealized_pnl: 500 })]);
  assert.equal(m.unpriced, 1);
  assert.equal(m.pnl.total, 500);
  const leg = m.rows[0].CE;
  assert.equal(leg.now, null);
  assert.equal(leg.pnl, null);
  assert.equal(leg.pct, null);
  // the unpriced leg's fill value must not water down the side's percentage
  assert.deepEqual(m.sides, [{ side: 'SELL', pnl: 500, pct: (500 / 6500) * 100 }]);
});

test('skips closed, non-option and unknown-index rows and resolves the index by strategy', () => {
  assert.deepEqual(toStrikeLegs([
    pos({ quantity: 0 }), pos({ option_type: 'FUT' }), pos({ strike: 0 }),
    pos({ strategy_id: 'X', underlying_scrip: 0 }),
  ], {}), []);
  assert.equal(toStrikeLegs([pos({ strategy_id: 'SN_A', underlying_scrip: 0 })], {})[0].scrip, 15);
  assert.equal(map([]), null);
});
