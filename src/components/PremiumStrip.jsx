import { useMemo } from 'react';
import { computePremiumTotals } from '../lib/premiumTotals';

const SOLD_COLOR = '#22d3ee';
const HEDGE_COLOR = '#a78bfa';
const HEDGE_TEXT = '#c4b5fd';
const MONO = { fontFamily: "'IBM Plex Mono', monospace", fontVariantNumeric: 'tabular-nums' };

const fmtPoints = (v) =>
    v == null ? '—' : v.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const fmtRupees = (v) => `₹${Math.round(v).toLocaleString()}`;

const Num = ({ children, color = 'var(--text)' }) => <span style={{ ...MONO, color }}>{children}</span>;

function Qty({ sold, hedge }) {
    return (
        <span>
            Qty <Num>{sold.qty.toLocaleString()}</Num> sold, <Num color={HEDGE_TEXT}>{hedge.qty.toLocaleString()}</Num> hedge
        </span>
    );
}

function Leg({ label, leg, color }) {
    return (
        <span>
            {label} <Num color={color}>{fmtPoints(leg.points)} pts</Num> <span style={MONO}>{fmtRupees(leg.rupees)}</span>
        </span>
    );
}

/** One option side. PE is mirrored so both sides read outward from the centre total. */
function Side({ name, side, maxRupees, mirrored }) {
    const { sold, hedge, net } = side;
    const barRupees = Math.max(sold.rupees, hedge.rupees);
    const barPct = maxRupees > 0 ? (barRupees / maxRupees) * 100 : 0;
    const hedgePct = barRupees > 0 ? (hedge.rupees / barRupees) * 100 : 0;
    const row = {
        display: 'flex', flexWrap: 'wrap', gap: '4px 16px', alignItems: 'baseline',
        flexDirection: mirrored ? 'row-reverse' : 'row',
    };
    return (
        <section aria-label={`${name} premium`} style={{ flex: '1 1 340px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ ...row, justifyContent: 'space-between' }}>
                <div style={{ ...row, gap: '0 12px' }}>
                    <span style={{ fontSize: 18, fontWeight: 700, color: 'var(--text)' }}>{name}</span>
                    <span style={{ ...MONO, fontSize: 24, fontWeight: 600, color: 'var(--text)' }}>
                        {fmtPoints(net.points)} <span style={{ fontSize: 14 }}>pts</span>
                    </span>
                    <span style={MONO}>{fmtRupees(net.rupees)}</span>
                    <span>Net</span>
                </div>
                <Qty sold={sold} hedge={hedge} />
            </div>
            <div aria-hidden="true" style={{ display: 'flex', flexDirection: row.flexDirection, height: 14, background: 'rgba(51,65,85,0.35)', borderRadius: 3, overflow: 'hidden' }}>
                <div style={{ display: 'flex', flexDirection: row.flexDirection, gap: hedgePct > 0 && hedgePct < 100 ? 2 : 0, width: `${barPct}%` }}>
                    <div style={{ flex: `${100 - hedgePct} 1 0`, background: SOLD_COLOR }} />
                    <div style={{ flex: `${hedgePct} 1 0`, background: HEDGE_COLOR }} />
                </div>
            </div>
            <div style={row}>
                <Leg label="Sold" leg={sold} color="var(--text)" />
                <Leg label="Hedges" leg={hedge} color={HEDGE_TEXT} />
            </div>
        </section>
    );
}

/** CE / PE premium sold and hedge cost for the open positions behind the payoff curve. */
export default function PremiumStrip({ positions, strategyUnderlyingById }) {
    const { PE, CE, total } = useMemo(
        () => computePremiumTotals(positions, strategyUnderlyingById),
        [positions, strategyUnderlyingById]
    );
    const maxRupees = Math.max(PE.sold.rupees, PE.hedge.rupees, CE.sold.rupees, CE.hedge.rupees);

    return (
        <div style={{
            display: 'flex', flexWrap: 'wrap', gap: '20px 32px', padding: '1rem 0.75rem',
            background: 'rgba(0,0,0,0.15)', borderBottom: '1px solid rgba(51,65,85,0.3)',
            fontSize: 13, color: 'var(--text-muted)',
        }}>
            <Side name="PE" side={PE} maxRupees={maxRupees} mirrored />
            <section aria-label="Total premium" style={{
                flex: '0 1 250px', minWidth: 0, margin: '0 auto', display: 'flex', flexDirection: 'column',
                alignItems: 'center', justifyContent: 'center', gap: 5, textAlign: 'center',
            }}>
                <span>Net premium, both sides</span>
                <span style={{ ...MONO, fontSize: 32, lineHeight: 1.1, fontWeight: 600, color: '#67e8f9' }}>
                    {fmtPoints(total.net.points)} <span style={{ fontSize: 16 }}>pts</span>
                </span>
                <span style={MONO}>{fmtRupees(total.net.rupees)}</span>
                <Qty sold={total.sold} hedge={total.hedge} />
            </section>
            <Side name="CE" side={CE} maxRupees={maxRupees} />
        </div>
    );
}
