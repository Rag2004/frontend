import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
    ResponsiveContainer, ComposedChart, Line, Area, XAxis, YAxis,
    CartesianGrid, Tooltip, ReferenceLine,
} from 'recharts';
import {
    INDEX_FILTERS,
    buildStrategyUnderlyingMap,
    indexFilterDisplayName,
    indexFilterForStrategy,
    NIFTY_SCRIP,
    SENSEX_SCRIP,
    strategyMatchesIndex,
} from '../lib/indexFilter';
import { API } from '../config/deskApi';
import AlgoSeriesPicker from './AlgoSeriesPicker';
import PremiumStrip from './PremiumStrip';

import { getStrategyDisplayName as cleanName } from '../lib/strategyDisplayNames';

const Mono = ({ children, color, size = '0.85rem' }) => (
    <span style={{ fontFamily: "'IBM Plex Mono', monospace", fontSize: size, color, fontVariantNumeric: 'tabular-nums' }}>{children}</span>
);

const LEG_COLORS = ['#22d3ee', '#34d399', '#f87171', '#fbbf24', '#a78bfa', '#fb923c', '#e879f9', '#6ee7b7'];

function nearestPrice(points, target) {
    if (!points.length || !Number.isFinite(target)) return null;
    let best = points[0].price;
    let bestDist = Math.abs(best - target);
    for (const point of points) {
        const dist = Math.abs(point.price - target);
        if (dist < bestDist) {
            best = point.price;
            bestDist = dist;
        }
    }
    return best;
}

export default function PayoffGraph({
    embedded = false,
    strategyFilter = null,
}) {
    const [positions, setPositions] = useState([]);
    const [spotPrice, setSpotPrice] = useState(0);
    const [loading, setLoading] = useState(true);
    const [selectedAlgos, setSelectedAlgos] = useState(() => new Set());
    const [indexFilter, setIndexFilter] = useState(INDEX_FILTERS.ALL);
    const [strategyUnderlyingById, setStrategyUnderlyingById] = useState({});
    const requestRef = useRef(0);
    const chartHeight = embedded ? 350 : 420;

    const loadData = useCallback(() => {
        const requestId = ++requestRef.current;
        fetch(`${API}/payoff-data`)
            .then((r) => {
                if (!r.ok) throw new Error('payoff-data');
                return r.json();
            })
            .then((d) => {
                if (requestId !== requestRef.current) return;
                const allPos = d.positions || [];
                const posByStrategy = strategyFilter
                    ? allPos.filter(p => p.strategy_id === strategyFilter)
                    : allPos;
                const pos = posByStrategy.filter((p) =>
                    strategyMatchesIndex(p.strategy_id, indexFilter, strategyUnderlyingById)
                );
                setPositions(pos);
                const prices = d.underlying_prices || {};
                const pick = indexFilter === INDEX_FILTERS.NIFTY
                    ? prices[String(NIFTY_SCRIP)]
                    : indexFilter === INDEX_FILTERS.SENSEX
                        ? prices[String(SENSEX_SCRIP)]
                        : prices[Object.keys(prices)[0]];
                setSpotPrice(Number(pick || 0));
            })
            .catch(() => {})
            .finally(() => {
                if (requestId === requestRef.current) setLoading(false);
            });
    }, [strategyFilter, indexFilter, strategyUnderlyingById]);

    useEffect(() => { loadData(); }, [loadData]);
    useEffect(() => {
        fetch(`${API}/strategy-configs`)
            .then((r) => r.json())
            .then((d) => setStrategyUnderlyingById(buildStrategyUnderlyingMap(d.configs || [])))
            .catch(() => setStrategyUnderlyingById({}));
    }, []);

    useEffect(() => {
        if (strategyFilter) {
            setIndexFilter(indexFilterForStrategy(strategyFilter, strategyUnderlyingById));
        } else {
            setIndexFilter(INDEX_FILTERS.ALL);
        }
    }, [strategyFilter, strategyUnderlyingById]);

    const { payoffData, strategies, breakevens } = useMemo(() => {
        if (!positions.length || !spotPrice) return { payoffData: [], strategies: [], breakevens: [] };

        const byStrategy = new Map();
        for (const pos of positions) {
            if (!pos.strike || !pos.option_type || !pos.strategy_id) continue;
            const bucket = byStrategy.get(pos.strategy_id);
            if (bucket) bucket.push(pos);
            else byStrategy.set(pos.strategy_id, [pos]);
        }
        const stratArr = Array.from(byStrategy.keys());

        const range = 3000;
        const steps = 200;
        const stepSize = (range * 2) / steps;
        const startPrice = spotPrice - range;

        const points = [];
        for (let i = 0; i <= steps; i++) {
            const expPrice = startPrice + i * stepSize;
            const row = { price: Math.round(expPrice * 100) / 100, combined: 0 };
            for (const sid of stratArr) {
                let stratPnl = 0;
                for (const pos of byStrategy.get(sid)) {
                    const { strike, option_type, side, quantity, avg_price } = pos;
                    const intrinsic =
                        option_type === 'CE'
                            ? Math.max(0, expPrice - strike)
                            : Math.max(0, strike - expPrice);
                    stratPnl += side === 'SELL'
                        ? (avg_price - intrinsic) * quantity
                        : (intrinsic - avg_price) * quantity;
                }
                row[`strat_${sid}`] = Math.round(stratPnl);
                row.combined += stratPnl;
            }
            row.combined = Math.round(row.combined);
            points.push(row);
        }

        const bkevens = [];
        for (let i = 1; i < points.length; i++) {
            if ((points[i - 1].combined <= 0 && points[i].combined > 0) ||
                (points[i - 1].combined >= 0 && points[i].combined < 0)) {
                bkevens.push(points[i].price);
            }
        }

        return { payoffData: points, strategies: stratArr, breakevens: bkevens };
    }, [positions, spotPrice]);

    const spotX = useMemo(() => nearestPrice(payoffData, spotPrice), [payoffData, spotPrice]);
    const overlayAlgos = strategyFilter ? [] : strategies.filter((sid) => selectedAlgos.has(sid));

    const CustomTooltip = ({ active, payload, label }) => {
        if (!active || !payload?.length) return null;
        return (
            <div style={{
                background: 'rgba(15,23,42,0.95)', border: '1px solid var(--border)',
                borderRadius: 6, padding: '0.6rem 0.8rem', fontSize: '0.75rem',
            }}>
                <div style={{ marginBottom: '0.4rem' }}>
                    <Mono size="0.75rem" color="var(--text)">Spot: {Number(label).toFixed(0)}</Mono>
                </div>
                {payload.map((p, i) => (
                    <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem' }}>
                        <span style={{ color: p.color, fontSize: '0.7rem' }}>{p.name}</span>
                        <Mono color={p.value >= 0 ? 'var(--positive)' : 'var(--negative)'} size="0.7rem">
                            ₹{p.value?.toLocaleString()}
                        </Mono>
                    </div>
                ))}
            </div>
        );
    };

    const maxProfit = payoffData.length ? Math.max(...payoffData.map(p => p.combined)) : 0;
    const maxLoss = payoffData.length ? Math.min(...payoffData.map(p => p.combined)) : 0;
    const waitingForSpot = !loading && positions.length > 0 && !(spotPrice > 0);

    return (
        <div style={{ background: embedded ? 'transparent' : 'var(--bg-card)', border: embedded ? 'none' : '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
            <div style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap',
                padding: '0.5rem 0.75rem', background: 'rgba(0,0,0,0.3)',
                borderBottom: '1px solid var(--border)', gap: '0.5rem',
            }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--accent)', fontWeight: 700, letterSpacing: '0.06em' }}>
                    ◉ PAYOFF AT EXPIRY
                </span>
                <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
                    {!strategyFilter && (
                        <AlgoSeriesPicker
                            strategies={strategies}
                            selected={selectedAlgos}
                            onChange={setSelectedAlgos}
                            labelFor={cleanName}
                        />
                    )}
                    {strategyFilter ? (
                        <Mono color="var(--text-muted)" size="0.7rem">
                            Underlying: {indexFilterDisplayName(indexFilter)}
                        </Mono>
                    ) : (
                        <select
                            value={indexFilter}
                            onChange={(e) => setIndexFilter(e.target.value)}
                            style={{ padding: '0.2rem 0.4rem', fontSize: '0.75rem', background: 'rgba(0,0,0,0.3)', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--text)' }}
                        >
                            <option value={INDEX_FILTERS.ALL}>All</option>
                            <option value={INDEX_FILTERS.NIFTY}>Nifty</option>
                            <option value={INDEX_FILTERS.SENSEX}>Sensex</option>
                        </select>
                    )}
                    {spotPrice > 0 && (
                        <Mono color="var(--warning)" size="0.7rem">SPOT: {spotPrice.toFixed(2)}</Mono>
                    )}
                    {breakevens.length > 0 && (
                        <Mono color="var(--text-muted)" size="0.7rem">
                            BE: {breakevens.map((be) => Math.round(be)).join(' / ')}
                        </Mono>
                    )}
                </div>
            </div>

            {payoffData.length > 0 && (
                <div style={{ display: 'flex', gap: '0.75rem', padding: '0.4rem 0.75rem', borderBottom: '1px solid rgba(51,65,85,0.3)' }}>
                    <div>
                        <div style={{ fontSize: '0.55rem', color: 'var(--text-muted)', letterSpacing: '0.06em' }}>MAX PROFIT</div>
                        <Mono color="var(--positive)" size="0.85rem">₹{maxProfit.toLocaleString()}</Mono>
                    </div>
                    <div>
                        <div style={{ fontSize: '0.55rem', color: 'var(--text-muted)', letterSpacing: '0.06em' }}>MAX LOSS</div>
                        <Mono color="var(--negative)" size="0.85rem">₹{maxLoss.toLocaleString()}</Mono>
                    </div>
                    <div>
                        <div style={{ fontSize: '0.55rem', color: 'var(--text-muted)', letterSpacing: '0.06em' }}>POSITIONS</div>
                        <Mono size="0.85rem">{positions.length}</Mono>
                    </div>
                    <div>
                        <div style={{ fontSize: '0.55rem', color: 'var(--text-muted)', letterSpacing: '0.06em' }}>BREAKEVEN</div>
                        <Mono color="var(--warning)" size="0.85rem">{breakevens.length > 0 ? breakevens.map((be) => Math.round(be)).join(' / ') : '—'}</Mono>
                    </div>
                </div>
            )}

            {positions.length > 0 && (
                <PremiumStrip positions={positions} strategyUnderlyingById={strategyUnderlyingById} />
            )}

            <div style={{ padding: '0.5rem', height: chartHeight, minWidth: 0 }}>
                {loading && positions.length === 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
                        <Mono color="var(--accent)">Loading position data...</Mono>
                    </div>
                ) : positions.length === 0 ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
                        <Mono color="var(--text-muted)">No open positions to compute payoff.</Mono>
                    </div>
                ) : waitingForSpot ? (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
                        <Mono color="var(--text-muted)">Waiting for spot</Mono>
                    </div>
                ) : (
                    <ResponsiveContainer width="100%" height={chartHeight - 16}>
                        <ComposedChart data={payoffData} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="rgba(51,65,85,0.4)" />
                            <XAxis
                                dataKey="price" tick={{ fill: '#94a3b8', fontSize: 10 }}
                                tickFormatter={v => v?.toFixed(0)}
                                interval="preserveStartEnd"
                            />
                            <YAxis
                                tick={{ fill: '#94a3b8', fontSize: 10 }}
                                tickFormatter={v => `₹${Math.abs(v) >= 1000 ? (v / 1000).toFixed(1) + 'k' : v}`}
                            />
                            <Tooltip content={<CustomTooltip />} />
                            <ReferenceLine y={0} stroke="rgba(255,255,255,0.3)" strokeWidth={1} />
                            {spotX != null && (
                                <ReferenceLine
                                    x={spotX}
                                    stroke="#fbbf24" strokeDasharray="4 4"
                                    label={{ value: 'SPOT', position: 'top', fill: '#fbbf24', fontSize: 10 }}
                                />
                            )}
                            {breakevens.map((be) => (
                                <ReferenceLine
                                    key={`be-${be}`} x={be}
                                    stroke="rgba(255,255,255,0.4)" strokeDasharray="2 4"
                                    label={{ value: `BE:${Math.round(be)}`, position: 'top', fill: '#94a3b8', fontSize: 9 }}
                                />
                            ))}

                            <Area
                                type="monotone" dataKey="combined"
                                stroke="#22d3ee" fill="rgba(34,211,238,0.06)"
                                strokeWidth={2.5} name="Combined" dot={false}
                                isAnimationActive={false}
                            />

                            {overlayAlgos.map((sid, i) => (
                                <Line
                                    key={sid} type="monotone" dataKey={`strat_${sid}`}
                                    stroke={LEG_COLORS[i % LEG_COLORS.length]}
                                    strokeWidth={1.5} name={cleanName(sid)} dot={false}
                                    strokeDasharray="4 2"
                                    isAnimationActive={false}
                                />
                            ))}
                        </ComposedChart>
                    </ResponsiveContainer>
                )}
            </div>
        </div>
    );
}
