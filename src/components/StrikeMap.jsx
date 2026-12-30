import { Fragment, useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { API, deskFetch } from '../config/deskApi';
import { useApiPoll } from '../hooks/useApiPoll';
import { formatInr } from '../lib/formatInr';
import { buildStrategyUnderlyingMap } from '../lib/indexFilter';
import { SPREAD_INDEXES } from '../lib/spreadMargin';
import { getStrategyDisplayName } from '../lib/strategyDisplayNames';
import { buildStrikeMap, toStrikeLegs } from '../lib/strikeMap';
import { cn } from '../lib/utils';

const SPOT_REFRESH_MS = 4000;

const COLUMNS = { pnl: 'P&L', pct: 'P&L %', price: 'Price now', lots: 'Lots' };
/** Calls read outwards to the left of the strike and puts to the right, so lots sit next to it on both sides. */
const SIDES = {
  CE: { title: 'Calls', columns: ['pnl', 'pct', 'price', 'lots'] },
  PE: { title: 'Puts', columns: ['lots', 'price', 'pct', 'pnl'] },
};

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

/** Stronger colour for a bigger gain or loss. */
function heatClass(pct) {
  if (!pct) return '';
  const size = Math.abs(pct);
  const level = size < 25 ? 1 : size < 50 ? 2 : 3;
  return `strike-pct--${pct > 0 ? 'up' : 'down'}${level}`;
}

function fmtPct(pct) {
  if (pct == null) return '—';
  const rounded = Number(pct.toFixed(1));
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)}%`;
}

function legValue(column, leg) {
  switch (column) {
    case 'lots':
      return (
        <span className={leg.side === 'BUY' ? 'strike-muted' : undefined}>
          {leg.side === 'SELL' ? 'Sold' : 'Bought'} {leg.lots.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
        </span>
      );
    case 'price':
      return (
        <>
          <div className="strike-now">{leg.now == null ? '—' : leg.now.toFixed(2)}</div>
          <div className="strike-fill">fill {leg.avg.toFixed(2)}</div>
        </>
      );
    case 'pct':
      return <span className={cn('strike-pct', heatClass(leg.pct))}>{fmtPct(leg.pct)}</span>;
    default:
      return leg.pnl == null ? '—' : <span className={tone(leg.pnl)}>{signedInr(leg.pnl)}</span>;
  }
}

function LegCells({ type, leg }) {
  const { columns } = SIDES[type];
  if (!leg) return <td colSpan={columns.length} />;
  const names = leg.strategyIds.map(getStrategyDisplayName).join(', ');
  return columns.map((column) => (
    <td key={column} className={`strike-col--${column} strike-${type.toLowerCase()}`} title={names}>
      {legValue(column, leg)}
    </td>
  ));
}

function NearestSold({ type, nearest }) {
  const name = type === 'CE' ? 'call' : 'put';
  let text = null;
  if (nearest) {
    const points = Math.round(Math.abs(nearest.away)).toLocaleString('en-IN');
    text = nearest.away < 0
      ? `Sold ${name} ${fmtStrike(nearest.strike)} is ${points} in the money`
      : `Nearest sold ${name} is ${points} ${type === 'CE' ? 'above' : 'below'}`;
  }
  return (
    <td
      colSpan={SIDES[type].columns.length}
      className={cn(`strike-${type.toLowerCase()}`, nearest?.away < 0 && 'strike-spot__itm')}
    >
      {text}
    </td>
  );
}

function SpotRow({ spot, nearestSold, rowRef }) {
  return (
    <tr className="strike-spot" ref={rowRef}>
      <NearestSold type="CE" nearest={nearestSold.CE} />
      <th scope="row" className="strike-col--strike" aria-label="Spot">
        {spot.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
      </th>
      <NearestSold type="PE" nearest={nearestSold.PE} />
    </tr>
  );
}

function SideTitle({ type, pnl }) {
  const { title, columns } = SIDES[type];
  return (
    <th scope="colgroup" colSpan={columns.length} className={`strike-${type.toLowerCase()}`}>
      {title} <span className={cn('strike-title__pnl', tone(pnl))}>{signedInr(pnl)}</span>
    </th>
  );
}

function ColumnHeads({ type }) {
  return SIDES[type].columns.map((column) => (
    <th key={column} scope="col" className={`strike-col--${column} strike-${type.toLowerCase()}`}>
      {COLUMNS[column]}
    </th>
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
 * when the index or expiry changes. Price updates never move the scroll position.
 */
function Chain({ map, spot, spotButtonRef, onOverflowChange }) {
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

  useLayoutEffect(() => {
    const box = boxRef.current;
    const check = () => onOverflowChange(box.scrollHeight > box.clientHeight + 1);
    const observer = new ResizeObserver(check);
    observer.observe(box);
    observer.observe(box.firstElementChild);
    check();
    return () => observer.disconnect();
  }, [onOverflowChange]);

  const spotRow = hasSpot && <SpotRow spot={spot} nearestSold={map.nearestSold} rowRef={spotRowRef} />;
  return (
    <div className="strike-map__scroll" ref={boxRef} tabIndex={0} role="region" aria-label="Strike chain">
      <table className="strike-table">
        <colgroup>
          {SIDES.CE.columns.map((column) => <col key={column} className={`strike-width--${column}`} />)}
          <col className="strike-width--strike" />
          {SIDES.PE.columns.map((column) => <col key={column} className={`strike-width--${column}`} />)}
        </colgroup>
        <thead>
          <tr className="strike-title">
            <SideTitle type="CE" pnl={map.pnl.CE} />
            <td />
            <SideTitle type="PE" pnl={map.pnl.PE} />
          </tr>
          <tr className="strike-heads">
            <ColumnHeads type="CE" />
            <th scope="col" className="strike-col--strike">Strike</th>
            <ColumnHeads type="PE" />
          </tr>
        </thead>
        <tbody>
          {map.rows.map((row, i) => (
            <Fragment key={row.key}>
              {map.spotIndex === i && spotRow}
              <tr>
                <LegCells type="CE" leg={row.CE} />
                <th scope="row" className={cn('strike-col--strike', row.repeat && 'strike-muted')}>{fmtStrike(row.strike)}</th>
                <LegCells type="PE" leg={row.PE} />
              </tr>
            </Fragment>
          ))}
          {map.spotIndex === map.rows.length && spotRow}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Open option legs on a strike chain, calls left and puts right: lots, price now, fill, and PnL in % and rupees.
 * `positionsStatus` is 'loading' | 'ok' | 'error'; on error the last good positions stay on screen.
 */
export default function StrikeMap({ positions, configs, positionsStatus }) {
  const [prices, setPrices] = useState({});
  const [pickedScrip, setPickedScrip] = useState(null);
  const [pickedExpiry, setPickedExpiry] = useState(null);
  const [overflows, setOverflows] = useState(false);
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
      <div className="strike-map__top">
        <div>
          <div className="strike-map__label">Open P&amp;L, {index.name} {formatExpiry(expiry)}</div>
          <div className={cn('strike-map__total', tone(map.pnl.total))}>{signedInr(map.pnl.total)}</div>
        </div>
        {map.sides.map(({ side, pnl, pct }) => (
          <div key={side}>
            <div className="strike-map__label">{side === 'SELL' ? 'Sold options' : 'Bought hedges'}</div>
            <div className={cn('strike-map__part', tone(pnl))}>{signedInr(pnl)} ({fmtPct(pct)})</div>
          </div>
        ))}
        <div className="strike-map__controls">
          {indexes.length > 1 && (
            <Switch
              label="Index"
              options={indexes.map((i) => ({ value: i.scrip, label: i.name }))}
              value={index.scrip}
              onChange={setPickedScrip}
            />
          )}
          {expiries.length > 1 && (
            <Switch
              label="Expiry"
              options={expiries.map((e) => ({ value: e, label: formatExpiry(e) }))}
              value={expiry}
              onChange={setPickedExpiry}
            />
          )}
          {overflows && map.spotIndex != null && (
            <button type="button" className="strike-map__spot" onClick={() => goToSpotRef.current?.()}>Go to spot</button>
          )}
        </div>
      </div>
      {(positionsStatus === 'error' || map.unpriced > 0 || map.spotIndex == null) && (
        <div className="strike-map__warn" role="status">
          {positionsStatus === 'error' && <span>Not updating. Showing the last positions.</span>}
          {map.unpriced > 0 && (
            <span>
              {map.unpriced} {map.unpriced === 1 ? 'leg has' : 'legs have'} no live price and {map.unpriced === 1 ? 'is' : 'are'} not in the P&amp;L.
            </span>
          )}
          {map.spotIndex == null && <span>No spot price right now.</span>}
        </div>
      )}
      <Chain
        key={`${index.scrip}|${expiry}`}
        map={map}
        spot={spot}
        spotButtonRef={goToSpotRef}
        onOverflowChange={setOverflows}
      />
    </section>
  );
}
