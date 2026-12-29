import { useMemo } from 'react';
import { formatInr } from '../lib/formatInr';
import { computePremiumTotals } from '../lib/premiumTotals';
import { getStrategyDisplayName } from '../lib/strategyDisplayNames';

const fmt = (v) => v.toLocaleString('en-IN', { maximumFractionDigits: 2 });

function QtyCell({ side }) {
    if (!side.soldQty && !side.hedgeQty) return <td>—</td>;
    return <td>{fmt(side.soldQty)}<small>{fmt(side.hedgeQty)} hedge</small></td>;
}

function Cells({ row, premium }) {
    return (
        <>
            <QtyCell side={row.CE} />
            <QtyCell side={row.PE} />
            <td>{fmt(row.spreads)}</td>
            <td className={row.unhedged > 0 ? 'payoff-warn' : ''}>{fmt(row.unhedged)}</td>
            <td>{row.margin == null ? '—' : formatInr(row.margin)}</td>
            <td>{formatInr(premium)}</td>
        </>
    );
}

/** Quantity, spreads and margin by strategy, with a total for each index. */
export default function SpreadTable({ margin, positions, strategyUnderlyingById }) {
    const premiumById = useMemo(() => {
        const byId = {};
        for (const { strategyId } of margin.strategies) {
            const own = positions.filter((p) => p.strategy_id === strategyId);
            byId[strategyId] = computePremiumTotals(own, strategyUnderlyingById).total.net.rupees;
        }
        return byId;
    }, [margin, positions, strategyUnderlyingById]);

    const rows = [...margin.strategies].sort((a, b) => a.scrip - b.scrip || b.spreads - a.spreads);
    return (
        <div className="payoff-card payoff-table-scroll">
            <table className="payoff-table">
                <thead>
                    <tr>
                        <th scope="col">Strategy</th>
                        <th scope="col">CE qty sold</th>
                        <th scope="col">PE qty sold</th>
                        <th scope="col">Spreads</th>
                        <th scope="col">Unhedged lots</th>
                        <th scope="col">Margin</th>
                        <th scope="col">Net premium</th>
                    </tr>
                </thead>
                <tbody>
                    {rows.map((row) => (
                        <tr key={row.strategyId}>
                            <th scope="row">{getStrategyDisplayName(row.strategyId)}</th>
                            <Cells row={row} premium={premiumById[row.strategyId]} />
                        </tr>
                    ))}
                </tbody>
                <tfoot>
                    {margin.indexes.map((index) => (
                        <tr key={index.scrip} className="payoff-table__total">
                            <th scope="row">{index.name} total</th>
                            <Cells
                                row={index}
                                premium={rows
                                    .filter((r) => r.scrip === index.scrip)
                                    .reduce((sum, r) => sum + premiumById[r.strategyId], 0)}
                            />
                        </tr>
                    ))}
                </tfoot>
            </table>
        </div>
    );
}
