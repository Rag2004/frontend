import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
    ResponsiveContainer, ComposedChart, Line, Area, XAxis, YAxis,
    CartesianGrid, Tooltip, ReferenceLine,
} from 'recharts';
import {
    INDEX_FILTERS,
    buildStrategyUnderlyingMap,
    indexFilterDisplayName,
    indexFilterForStrategy,
    resolveUnderlyingScrip,
    strategyMatchesIndex,
} from '../lib/indexFilter';
import { API, deskFetch } from '../config/deskApi';
import { useApiPoll } from '../hooks/useApiPoll';
import { useSpreadMargin } from '../hooks/useSpreadMargin';
import { formatInr } from '../lib/formatInr';
import { computePayoff } from '../lib/payoffCurve';
import { computePremiumTotals } from '../lib/premiumTotals';
import { SPREAD_INDEXES, computeSpreadMargin } from '../lib/spreadMargin';
import { getStrategyDisplayName as cleanName } from '../lib/strategyDisplayNames';
import AlgoSeriesPicker from './AlgoSeriesPicker';
import MarginPanel from './MarginPanel';
import PremiumStrip from './PremiumStrip';
import SpreadTable from './SpreadTable';

const REFRESH_MS = 10000;
const LEG_COLORS = ['#34d399', '#f87171', '#fbbf24', '#a78bfa', '#fb923c', '#e879f9', '#6ee7b7', '#60a5fa'];

const fmtNum = (v) => v.toLocaleString('en-IN', { maximumFractionDigits: 2 });
const fmtPrice = (v) => Math.round(v).toLocaleString('en-IN');
const fmtLimit = (v) => (Number.isFinite(v) ? formatInr(v) : 'Unlimited');

function axisTicks([min, max]) {
    const step = [250, 500, 1000, 2000, 5000].find((s) => (max - min) / s <= 14) || 10000;
    const ticks = [];
    for (let t = Math.ceil(min / step) * step; t <= max; t += step) ticks.push(t);
    return ticks;
}

function PayoffTooltip({ active, payload, label }) {
    if (!active || !payload?.length) return null;
    return (
        <div className="payoff-tooltip">
            <div>At {fmtPrice(Number(label))}</div>
            {payload.map((p) => (
                <div key={p.dataKey} className="payoff-row">
                    <span style={{ color: p.color }}>{p.name}</span>
                    <b className={p.value >= 0 ? 'payoff-pos' : 'payoff-neg'}>{formatInr(p.value)}</b>
                </div>
            ))}
        </div>
    );
}

function Tile({ label, value, sub, tone = '' }) {
    return (
        <div className="qd-kpi-tile">
            <div className="qd-kpi-tile__label">{label}</div>
            <div className={`qd-kpi-tile__value ${tone}`}>{value}</div>
            {sub && <div className="qd-kpi-tile__sub">{sub}</div>}
        </div>
    );
}

/** Quantities stay separate per index because the contract sizes differ. */
function QtyTile({ side, indexes }) {
    return (
        <div className="qd-kpi-tile">
            <div className="qd-kpi-tile__label">{side} quantity</div>
            {indexes.length === 0 && <div className="qd-kpi-tile__value">—</div>}
            {indexes.map((index) => {
                const { soldQty, hedgeQty, soldLots } = index[side];
                return (
                    <div key={index.scrip}>
                        <div className="qd-kpi-tile__value">
                            {fmtNum(soldQty)} <span className="payoff-unit">{indexes.length > 1 ? `${index.name} sold` : 'sold'}</span>
                        </div>
                        <div className="qd-kpi-tile__sub">{fmtNum(hedgeQty)} hedge · {fmtNum(soldLots)} {soldLots === 1 ? 'lot' : 'lots'} sold</div>
                    </div>
                );
            })}
        </div>
    );
}

export default function PayoffGraph({ embedded = false, strategyFilter = null }) {
    const [data, setData] = useState({ positions: [], prices: {} });
    const [loading, setLoading] = useState(true);
    const [loadFailed, setLoadFailed] = useState(false);
    const [selectedAlgos, setSelectedAlgos] = useState(() => new Set());
    const [pickedFilter, setPickedFilter] = useState(INDEX_FILTERS.ALL);
    const [pickedChartScrip, setPickedChartScrip] = useState(null);
    const [strategyUnderlyingById, setStrategyUnderlyingById] = useState({});
    const requestRef = useRef(0);
    const { costs, loadFailed: costLoadFailed, saveCost } = useSpreadMargin();

    const loadData = useCallback(async () => {
        const requestId = ++requestRef.current;
        try {
            const res = await deskFetch(`${API}/payoff-data`);
            if (!res.ok) throw new Error('payoff-data');
            const body = await res.json();
            if (requestId !== requestRef.current) return;
            setData({ positions: body.positions || [], prices: body.underlying_prices || {} });
            setLoadFailed(false);
        } catch {
            if (requestId === requestRef.current) setLoadFailed(true);
        } finally {
            if (requestId === requestRef.current) setLoading(false);
        }
    }, []);
    useApiPoll(loadData, REFRESH_MS);

    useEffect(() => {
        deskFetch(`${API}/strategy-configs`)
            .then((r) => r.json())
            .then((d) => setStrategyUnderlyingById(buildStrategyUnderlyingMap(d.configs || [])))
            .catch(() => setStrategyUnderlyingById({}));
    }, []);

    const indexFilter = strategyFilter
        ? indexFilterForStrategy(strategyFilter, strategyUnderlyingById)
        : pickedFilter;

    const positions = useMemo(
        () => data.positions.filter((p) =>
            strategyFilter
                ? p.strategy_id === strategyFilter
                : strategyMatchesIndex(p.strategy_id, indexFilter, strategyUnderlyingById)
        ),
        [data.positions, strategyFilter, indexFilter, strategyUnderlyingById]
    );
    const margin = useMemo(
        () => computeSpreadMargin(positions, strategyUnderlyingById, costs),
        [positions, strategyUnderlyingById, costs]
    );
    const premium = useMemo(
        () => computePremiumTotals(positions, strategyUnderlyingById),
        [positions, strategyUnderlyingById]
    );

    // Nifty and Sensex strikes cannot share a price axis, so the chart shows one index at a time.
    const chartIndex = margin.indexes.find((i) => i.scrip === pickedChartScrip) || margin.indexes[0] || null;
    const chartScrip = chartIndex?.scrip ?? null;
    const spot = Number(data.prices[String(chartScrip)] || 0);
    const chartPositions = useMemo(
        () => positions.filter((p) => resolveUnderlyingScrip(p.strategy_id, strategyUnderlyingById) === chartScrip),
        [positions, strategyUnderlyingById, chartScrip]
    );
    const payoff = useMemo(() => computePayoff(chartPositions, spot), [chartPositions, spot]);

    const strategies = useMemo(() => [...new Set(chartPositions.map((p) => p.strategy_id))], [chartPositions]);
    const overlayAlgos = strategyFilter ? [] : strategies.filter((sid) => selectedAlgos.has(sid));
    const bothOpen = margin.indexes.length > 1;
    const chartSuffix = bothOpen ? `, ${chartIndex.name}` : '';
    const netPoints = premium.total.net.points;

    let message = null;
    if (loading) message = 'Loading positions…';
    else if (!positions.length) message = loadFailed ? 'Could not load positions. Retrying.' : 'No open positions.';
    else if (!chartIndex) message = 'No option positions with a known index.';
    else if (!(spot > 0)) message = `Waiting for ${chartIndex.name} spot`;
    else if (!payoff) message = 'Positions have no strikes to plot.';

    return (
        <div className={`payoff ${embedded ? '' : 'payoff--framed'}`}>
            <header className="payoff-head">
                <h3>Payoff at expiry</h3>
                <div className="payoff-head__controls">
                    {loadFailed && positions.length > 0 && (
                        <span className="payoff-warn" role="status">Not updating. Showing the last positions.</span>
                    )}
                    {SPREAD_INDEXES.filter((i) => margin.indexes.some((m) => m.scrip === i.scrip)).map((i) => {
                        const price = Number(data.prices[String(i.scrip)] || 0);
                        return price > 0 && (
                            <span key={i.scrip} className="payoff-spot">
                                {i.name} {price.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                            </span>
                        );
                    })}
                    {strategyFilter ? (
                        <span>{indexFilterDisplayName(indexFilter)}</span>
                    ) : (
                        <>
                            <AlgoSeriesPicker
                                strategies={strategies}
                                selected={selectedAlgos}
                                onChange={setSelectedAlgos}
                                labelFor={cleanName}
                            />
                            <select aria-label="Index" value={pickedFilter} onChange={(e) => setPickedFilter(e.target.value)}>
                                <option value={INDEX_FILTERS.ALL}>All</option>
                                <option value={INDEX_FILTERS.NIFTY}>Nifty</option>
                                <option value={INDEX_FILTERS.SENSEX}>Sensex</option>
                            </select>
                        </>
                    )}
                </div>
            </header>

            {positions.length > 0 && (
                <div className="payoff-tiles">
                    <Tile
                        label="Total margin"
                        value={margin.total.margin == null ? 'Enter cost' : formatInr(margin.total.margin)}
                        sub={`${fmtNum(margin.total.spreads)} spreads`}
                        tone="payoff-accent"
                    />
                    <QtyTile side="CE" indexes={margin.indexes} />
                    <QtyTile side="PE" indexes={margin.indexes} />
                    <Tile
                        label="Net premium"
                        value={formatInr(premium.total.net.rupees)}
                        sub={netPoints == null ? null : `${netPoints.toLocaleString('en-IN', { maximumFractionDigits: 1 })} pts`}
                    />
                    <Tile
                        label={`Max profit${chartSuffix}`}
                        value={payoff ? fmtLimit(payoff.maxProfit) : '—'}
                        tone="payoff-pos"
                    />
                    <Tile
                        label={`Max loss${chartSuffix}`}
                        value={payoff ? fmtLimit(payoff.maxLoss) : '—'}
                        tone="payoff-neg"
                    />
                    <Tile
                        label={`Breakeven${chartSuffix}`}
                        value={payoff?.breakevens.length ? payoff.breakevens.map(fmtPrice).join(' / ') : '—'}
                    />
                </div>
            )}

            <div className={positions.length > 0 ? 'payoff-body' : ''}>
                <div className="payoff-card payoff-chart">
                    {bothOpen && (
                        <div className="payoff-switch" role="group" aria-label="Index on chart">
                            {margin.indexes.map((i) => (
                                <button
                                    key={i.scrip}
                                    type="button"
                                    aria-pressed={i.scrip === chartScrip}
                                    onClick={() => setPickedChartScrip(i.scrip)}
                                >
                                    {i.name}
                                </button>
                            ))}
                        </div>
                    )}
                    {message ? (
                        <div className="payoff-chart__message">{message}</div>
                    ) : (
                        <div className="payoff-chart__plot">
                            <ResponsiveContainer width="100%" height="100%">
                                <ComposedChart data={payoff.points} margin={{ top: 22, right: 20, left: 10, bottom: 5 }}>
                                    <CartesianGrid vertical={false} stroke="rgba(51,65,85,0.4)" />
                                    <XAxis
                                        dataKey="price" type="number" domain={payoff.domain} ticks={axisTicks(payoff.domain)}
                                        tick={{ fill: '#94a3b8', fontSize: 11 }} tickFormatter={fmtPrice}
                                    />
                                    <YAxis
                                        width={64} tick={{ fill: '#94a3b8', fontSize: 11 }}
                                        tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${v < 0 ? '-' : ''}₹${fmtNum(Math.abs(v) / 1000)}k` : formatInr(v))}
                                    />
                                    <Tooltip content={<PayoffTooltip />} />
                                    <ReferenceLine y={0} stroke="rgba(255,255,255,0.3)" />
                                    <ReferenceLine
                                        x={spot} stroke="#fbbf24" strokeDasharray="4 4"
                                        label={{ value: 'Spot', position: 'top', fill: '#fbbf24', fontSize: 11 }}
                                    />
                                    {payoff.breakevens
                                        .filter((be) => be >= payoff.domain[0] && be <= payoff.domain[1])
                                        .map((be) => (
                                            <ReferenceLine
                                                key={be} x={be} stroke="rgba(255,255,255,0.4)" strokeDasharray="2 4"
                                                label={{ value: `BE ${fmtPrice(be)}`, position: 'insideBottomLeft', fill: '#cbd5e1', fontSize: 11 }}
                                            />
                                        ))}
                                    <Area
                                        type="linear" dataKey="combined" name="Combined"
                                        stroke="#22d3ee" fill="rgba(34,211,238,0.08)" strokeWidth={2.5}
                                        dot={false} isAnimationActive={false}
                                    />
                                    {overlayAlgos.map((sid, i) => (
                                        <Line
                                            key={sid} type="linear" dataKey={`strat_${sid}`} name={cleanName(sid)}
                                            stroke={LEG_COLORS[i % LEG_COLORS.length]} strokeWidth={1.5} strokeDasharray="4 2"
                                            dot={false} isAnimationActive={false}
                                        />
                                    ))}
                                </ComposedChart>
                            </ResponsiveContainer>
                        </div>
                    )}
                </div>
                {positions.length > 0 && (
                    <aside className="payoff-side">
                        <MarginPanel margin={margin} loadFailed={costLoadFailed} onSaveCost={saveCost} />
                        <PremiumStrip premium={premium} />
                    </aside>
                )}
            </div>

            {!strategyFilter && margin.strategies.length > 0 && (
                <SpreadTable margin={margin} positions={positions} strategyUnderlyingById={strategyUnderlyingById} />
            )}
        </div>
    );
}
