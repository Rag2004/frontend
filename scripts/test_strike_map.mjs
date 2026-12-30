import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStrikeMap, heatClass, toStrikeLegs } from '../src/lib/strikeMap.js';

const pos = (over) => ({
  strategy_id: 'NF_A', underlying_scrip: 13, expiry: '2027-01-05', strike: 25000,
  option_type: 'CE', side: 'SELL', quantity: 65, avg_price: 100, unrealized_pnl: 0, ...over,
});
const map = (positions, spot = 0) => buildStrikeMap(toStrikeLegs(positions, {}), spot);

test('combines strategies on one strike with a quantity-weighted average fill', () => {
  // price now is 90 for both legs
  const { rows } = map([
    pos({ quantity: 65, avg_price: 100, unrealized_pnl: 650 }),
    pos({ strategy_id: 'NF_B', quantity: 195, avg_price: 120, unrealized_pnl: 5850 }),
  ]);
  const [leg] = rows[0].CE;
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
  assert.deepEqual(rows[0].CE.map((l) => [l.side, l.avg, l.now]), [['SELL', 100, 80], ['BUY', 90, 80]]);
  assert.equal(pnl.total, 650);
});

test('fills empty strikes and places the spot line', () => {
  const legs = [pos({ strike: 25000 }), pos({ strike: 24850, option_type: 'PE' })];
  const strikes = map(legs).rows.map((r) => r.strike);
  assert.deepEqual(strikes, [25000, 24950, 24900, 24850]);
  assert.equal(map(legs, 24912).spotIndex, 2);
  assert.equal(map(legs, 24900).spotIndex, 2);
  assert.equal(map(legs, 26000).spotIndex, 0);
  assert.equal(map(legs, 24000).spotIndex, 4);
  assert.equal(map(legs, 0).spotIndex, null);
});

test('shows only held strikes when the ladder would be too long', () => {
  assert.equal(map([pos({ strike: 20000 }), pos({ strike: 28000 })]).rows.length, 2);
});

test('a leg without a live price is not counted as zero PnL', () => {
  const m = map([pos({ unrealized_pnl: null }), pos({ strike: 25050, unrealized_pnl: 500 })]);
  assert.equal(m.unpriced, 1);
  assert.equal(m.pnl.total, 500);
  const [leg] = m.rows[1].CE;
  assert.equal(leg.now, null);
  assert.equal(leg.pnl, null);
  assert.equal(heatClass(leg.pct), 'strike-heat--none');
});

test('skips closed, non-option and unknown-index rows and resolves the index by strategy', () => {
  assert.deepEqual(toStrikeLegs([
    pos({ quantity: 0 }), pos({ option_type: 'FUT' }), pos({ strike: 0 }),
    pos({ strategy_id: 'X', underlying_scrip: 0 }),
  ], {}), []);
  assert.equal(toStrikeLegs([pos({ strategy_id: 'SN_A', underlying_scrip: 0 })], {})[0].scrip, 15);
  assert.equal(map([]), null);
});

test('heat levels follow the legend', () => {
  assert.equal(heatClass(9.9), 'strike-heat--up1');
  assert.equal(heatClass(10), 'strike-heat--up2');
  assert.equal(heatClass(-25), 'strike-heat--down3');
});
