import { Fragment, useCallback, useMemo, useState } from 'react';
import { API, deskFetch } from '../config/deskApi';
import { useApiPoll } from '../hooks/useApiPoll';
import { formatInr } from '../lib/formatInr';
import { buildStrategyUnderlyingMap } from '../lib/indexFilter';
import { SPREAD_INDEXES } from '../lib/spreadMargin';
import { getStrategyDisplayName } from '../lib/strategyDisplayNames';
import { buildStrikeMap, heatClass, toStrikeLegs } from '../lib/strikeMap';

const SPOT_REFRESH_MS = 10000;

const LEGEND = [
  [-30, 'Losing 25%+'],
  [-15, '10–25%'],
  [-5, 'under 10%'],
  [5, 'under 10%'],
  [15, '10–25%'],
  [30, 'Winning 25%+'],
];

const COLUMNS = {
  lots: (leg) => (
    <>
      <span className={`strike-side strike-side--${leg.side.toLowerCase()}`}>{leg.side}</span>{' '}
      {leg.lots.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
    </>
  ),
  avg: (leg) => leg.avg.toFixed(2),
  now: (leg) => (leg.now == null ? '—' : leg.now.toFixed(2)),
  pnl: (leg) => (leg.pnl == null ? '—' : <strong>{signedInr(leg.pnl)}</strong>),
};
const PE_ORDER = ['lots', 'avg', 'now', 'pnl'];
const CE_ORDER = [...PE_ORDER].reverse();
const HEADERS = { lots: 'lots', avg: 'avg fill', now: 'now', pnl: 'P&L' };

function signedInr(value) {
  return `${Math.round(value) > 0 ? '+' : ''}${formatInr(value)}`;
}

function formatExpiry(expiry) {
  const date = new Date(`${expiry}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return expiry || 'No expiry';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

function tone(value) {
  if (value > 0) return 'green';
  return value < 0 ? 'red' : '';
}

function Side({ legs, order }) {
  return order.map((column) => (
    <td key={column} className={`strike-cell strike-cell--${column}`}>
      {legs.map((leg) => (
        <div
          key={leg.side}
          className={`strike-heat ${heatClass(leg.pct)}`}
          title={leg.strategyIds.map(getStrategyDisplayName).join(', ')}
        >
          {COLUMNS[column](leg)}
        </div>
      ))}
    </td>
  ));
}

function SpotRow({ spot }) {
  return (
    <tr className="strike-spot">
      <td colSpan={4} />
      <th scope="row">Spot {spot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</th>
      <td colSpan={4} />
    </tr>
  );
}

function Switch({ label, options, value, onChange }) {
  return (
    <div className="pnl-env-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={o.value === value ? 'active' : ''}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Open option legs on a strike ladder: lots, average fill, price now and PnL, tinted by gain or loss.
 * `positionsStatus` is 'loading' | 'ok' | 'error'; on error the last good positions stay on screen.
 */
export default function StrikeMap({ positions, configs, positionsStatus }) {
  const [prices, setPrices] = useState({});
  const [pickedScrip, setPickedScrip] = useState(null);
  const [pickedExpiry, setPickedExpiry] = useState(null);

  const loadSpot = useCallback(async () => {
    try {
      const res = await deskFetch(`${API}/payoff-data`);
      if (!res.ok) throw new Error('payoff-data');
      const body = await res.json();
      setPrices(body.underlying_prices || {});
    } catch {
      // An old spot line would mislead, so hide it until the next good answer.
      setPrices({});
    }
  }, []);
  useApiPoll(loadSpot, SPOT_REFRESH_MS);

  const legs = useMemo(
    () => toStrikeLegs(positions, buildStrategyUnderlyingMap(configs)),
    [positions, configs]
  );
  const indexes = SPREAD_INDEXES.filter((i) => legs.some((l) => l.scrip === i.scrip));
  const index = indexes.find((i) => i.scrip === pickedScrip) || indexes[0] || null;
  const indexLegs = legs.filter((l) => l.scrip === index?.scrip);
  const expiries = [...new Set(indexLegs.map((l) => l.expiry))].sort();
  const expiry = expiries.includes(pickedExpiry) ? pickedExpiry : expiries[0];
  const spot = Number(prices[String(index?.scrip)] || 0);
  const map = buildStrikeMap(indexLegs.filter((l) => l.expiry === expiry), spot);

  if (!map) {
    const message = {
      loading: 'Loading positions…',
      error: 'Could not load positions. Retrying.',
      ok: 'No open option positions.',
    }[positionsStatus];
    return <p className="no-positions" role="status">{message}</p>;
  }

  return (
    <section className="strike-map" aria-label="Strike map">
      <div className="strike-map__bar">
        <Switch
          label="Index"
          options={indexes.map((i) => ({ value: i.scrip, label: i.name }))}
          value={index.scrip}
          onChange={setPickedScrip}
        />
        <Switch
          label="Expiry"
          options={expiries.map((e) => ({ value: e, label: formatExpiry(e) }))}
          value={expiry}
          onChange={setPickedExpiry}
        />
        {[['Open P&L', map.pnl.total], ['CE side', map.pnl.CE], ['PE side', map.pnl.PE]].map(([label, value]) => (
          <div key={label}>
            <div className="strike-map__label">{label}</div>
            <div className={`strike-map__value ${tone(value)}`}>{signedInr(value)}</div>
          </div>
        ))}
        {positionsStatus === 'error' && (
          <span className="strike-map__warn" role="status">Not updating. Showing the last positions.</span>
        )}
        {map.unpriced > 0 && (
          <span className="strike-map__warn">
            {map.unpriced} {map.unpriced === 1 ? 'leg has' : 'legs have'} no live price and {map.unpriced === 1 ? 'is' : 'are'} not in the P&amp;L.
          </span>
        )}
      </div>

      <div className="strike-map__legend">
        <span>Colour = gain or loss as % of average fill</span>
        {LEGEND.map(([pct, label]) => (
          <span key={pct} className={`strike-heat ${heatClass(pct)}`}>{label}</span>
        ))}
      </div>

      <div className="strike-map__scroll">
        <table className="strike-table">
          <thead>
            <tr>
              {CE_ORDER.map((c) => <th key={c} scope="col" className={`strike-cell--${c}`}>CE {HEADERS[c]}</th>)}
              <th scope="col" className="strike-cell--strike">Strike</th>
              {PE_ORDER.map((c) => <th key={c} scope="col" className={`strike-cell--${c}`}>PE {HEADERS[c]}</th>)}
            </tr>
          </thead>
          <tbody>
            {map.rows.map((row, i) => (
              <Fragment key={row.strike}>
                {map.spotIndex === i && <SpotRow spot={spot} />}
                <tr>
                  <Side legs={row.CE} order={CE_ORDER} />
                  <th scope="row" className={row.CE.length || row.PE.length ? 'strike-row strike-row--held' : 'strike-row'}>
                    {row.strike.toLocaleString('en-IN')}
                  </th>
                  <Side legs={row.PE} order={PE_ORDER} />
                </tr>
              </Fragment>
            ))}
            {map.spotIndex === map.rows.length && <SpotRow spot={spot} />}
          </tbody>
        </table>
      </div>
    </section>
  );
}
