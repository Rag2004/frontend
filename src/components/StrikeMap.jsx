import { Fragment, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { API, deskFetch } from '../config/deskApi';
import { useApiPoll } from '../hooks/useApiPoll';
import { formatInr } from '../lib/formatInr';
import { buildStrategyUnderlyingMap } from '../lib/indexFilter';
import { SPREAD_INDEXES } from '../lib/spreadMargin';
import { getStrategyDisplayName } from '../lib/strategyDisplayNames';
import { buildStrikeMap, toStrikeLegs } from '../lib/strikeMap';
import { cn } from '../lib/utils';

const SPOT_REFRESH_MS = 10000;
const STRIKE_VIEWS = [
  { value: false, label: 'My strikes' },
  { value: true, label: 'All strikes' },
];

const HEADERS = { lots: 'lots', avg: 'avg fill', now: 'now', pct: 'P&L %', pnl: 'P&L' };
const PE_ORDER = ['lots', 'avg', 'now', 'pct', 'pnl'];
const CE_ORDER = [...PE_ORDER].reverse();
const SIDES = { CE: CE_ORDER, PE: PE_ORDER };

const fmtStrike = (strike) => strike.toLocaleString('en-IN');
const signedInr = (value) => `${Math.round(value) > 0 ? '+' : ''}${formatInr(value)}`;

function tone(value) {
  if (value > 0) return 'green';
  return value < 0 ? 'red' : '';
}

function formatExpiry(expiry) {
  const date = new Date(`${expiry}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return expiry || 'No expiry';
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' });
}

/** Gain or loss against the fill price, signed by what it means for the leg. */
function PctPill({ pct }) {
  if (pct == null) return '—';
  const rounded = Number(pct.toFixed(1));
  return (
    <span className={cn('strike-pct', rounded > 0 && 'strike-pct--up', rounded < 0 && 'strike-pct--down')}>
      {rounded > 0 ? '+' : ''}{rounded.toFixed(1)}%
    </span>
  );
}

function PnlBar({ pnl, maxPnl }) {
  if (pnl == null) return <div className="strike-pnl"><span>—</span></div>;
  return (
    <div className="strike-pnl">
      <span>{signedInr(pnl)}</span>
      <div className="strike-pnl__lane" aria-hidden="true">
        {pnl !== 0 && (
          <div
            className={pnl > 0 ? 'strike-pnl__up' : 'strike-pnl__down'}
            style={{ width: `${(Math.abs(pnl) / maxPnl) * 100}%` }}
          />
        )}
      </div>
    </div>
  );
}

function legValue(column, leg, maxPnl) {
  switch (column) {
    case 'lots':
      return (
        <>
          <span className={`strike-side strike-side--${leg.side.toLowerCase()}`}>{leg.side}</span>{' '}
          <span className="strike-lots">{leg.lots.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
        </>
      );
    case 'avg':
      return leg.avg.toFixed(2);
    case 'now':
      return leg.now == null ? '—' : <strong>{leg.now.toFixed(2)}</strong>;
    case 'pct':
      return <PctPill pct={leg.pct} />;
    default:
      return <PnlBar pnl={leg.pnl} maxPnl={maxPnl} />;
  }
}

function LegCells({ type, leg, itm, maxPnl }) {
  const names = leg?.strategyIds.map(getStrategyDisplayName).join(', ');
  return SIDES[type].map((column) => (
    <td
      key={column}
      className={cn(`strike-col--${column}`, `strike-${type.toLowerCase()}`, itm && 'strike-itm')}
      title={names}
    >
      {leg && legValue(column, leg, maxPnl)}
    </td>
  ));
}

function SpotRow({ spot, rowRef }) {
  return (
    <tr className="strike-spot" ref={rowRef}>
      <td colSpan={CE_ORDER.length} />
      <th scope="row" className="strike-col--strike">
        Spot {spot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </th>
      <td colSpan={PE_ORDER.length} />
    </tr>
  );
}

function HeaderCells({ type }) {
  return SIDES[type].map((column) => (
    <th key={column} scope="col" className={`strike-col--${column} strike-${type.toLowerCase()}`}>
      {type} {HEADERS[column]}
    </th>
  ));
}

function TotalCells({ type, value }) {
  return SIDES[type].map((column) => (
    <td key={column} className={`strike-col--${column} strike-${type.toLowerCase()}`}>
      {column === 'pnl' && <span className={tone(value)}>{signedInr(value)}</span>}
    </td>
  ));
}

function Switch({ label, options, value, onChange }) {
  return (
    <div className="pnl-env-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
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
 * The scrolling chain. It centres on spot when it mounts, so the parent remounts it (by key)
 * when the index, expiry or strike view changes. Price updates never move the scroll position.
 */
function Chain({ map, spot, spotButtonRef }) {
  const boxRef = useRef(null);
  const spotRowRef = useRef(null);
  const settledRef = useRef(false);

  const centreOnSpot = useCallback((behavior) => {
    const box = boxRef.current;
    const row = spotRowRef.current;
    if (!box || !row) return;
    box.scrollTo({ top: row.offsetTop - (box.clientHeight - row.offsetHeight) / 2, behavior });
  }, []);

  const hasSpot = map.spotIndex != null;
  useLayoutEffect(() => {
    if (!hasSpot || settledRef.current) return;
    settledRef.current = true;
    // Spot can arrive after the rows. Leave the chain alone if it was already scrolled by hand.
    if (boxRef.current.scrollTop === 0) centreOnSpot('auto');
  }, [hasSpot, centreOnSpot]);

  useLayoutEffect(() => {
    spotButtonRef.current = () => {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      centreOnSpot(calm ? 'auto' : 'smooth');
    };
  }, [spotButtonRef, centreOnSpot]);

  const spotRow = hasSpot && <SpotRow spot={spot} rowRef={spotRowRef} />;
  return (
    <div className="strike-map__scroll" ref={boxRef} tabIndex={0} role="region" aria-label="Strike chain">
      <table className="strike-table">
        <thead>
          <tr>
            <HeaderCells type="CE" />
            <th scope="col" className="strike-col--strike">Strike</th>
            <HeaderCells type="PE" />
          </tr>
        </thead>
        <tbody>
          {map.rows.map((row, i) => (
            <Fragment key={row.key}>
              {map.spotIndex === i && spotRow}
              <tr className={cn(row.kind === 'held' && !row.repeat && 'strike-held', row.kind === 'gap' && 'strike-gap')}>
                <LegCells type="CE" leg={row.CE} itm={hasSpot && row.strike < spot} maxPnl={map.maxPnl} />
                <th scope="row" className="strike-col--strike">
                  {fmtStrike(row.strike)}
                  {row.kind === 'gap' && row.strikeTo !== row.strike && ` – ${fmtStrike(row.strikeTo)}`}
                </th>
                <LegCells type="PE" leg={row.PE} itm={hasSpot && row.strike > spot} maxPnl={map.maxPnl} />
              </tr>
            </Fragment>
          ))}
          {map.spotIndex === map.rows.length && spotRow}
        </tbody>
        <tfoot>
          <tr>
            <TotalCells type="CE" value={map.pnl.CE} />
            <th scope="row" className="strike-col--strike">Total</th>
            <TotalCells type="PE" value={map.pnl.PE} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/**
 * Open option legs on a strike chain: lots, average fill, price now, and PnL in % of the fill and in rupees.
 * `positionsStatus` is 'loading' | 'ok' | 'error'; on error the last good positions stay on screen.
 */
export default function StrikeMap({ positions, configs, positionsStatus }) {
  const [prices, setPrices] = useState({});
  const [pickedScrip, setPickedScrip] = useState(null);
  const [pickedExpiry, setPickedExpiry] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const goToSpotRef = useRef(null);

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
  const map = buildStrikeMap(indexLegs.filter((l) => l.expiry === expiry), spot, { showAll });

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
        <Switch label="Strikes shown" options={STRIKE_VIEWS} value={showAll} onChange={setShowAll} />
        {map.spotIndex != null ? (
          <button type="button" className="strike-map__spot" onClick={() => goToSpotRef.current?.()}>Go to spot</button>
        ) : (
          <span className="strike-map__warn">No spot price</span>
        )}
        <div className="strike-map__stat">
          Open P&amp;L <strong className={tone(map.pnl.total)}>{signedInr(map.pnl.total)}</strong>
        </div>
        {map.sides.map(({ side, pnl, pct }) => (
          <div key={side} className="strike-map__stat">
            {side === 'SELL' ? 'Sold legs' : 'Bought legs'} <strong className={tone(pnl)}>{signedInr(pnl)}</strong>
            <PctPill pct={pct} />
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
        <span className="strike-map__key">P&amp;L % = gain or loss against your fill price. Bar = rupees.</span>
      </div>
      <Chain key={`${index.scrip}|${expiry}|${showAll}`} map={map} spot={spot} spotButtonRef={goToSpotRef} />
    </section>
  );
}
