import { formatInr } from '../lib/formatInr';

const fmtPoints = (v) =>
    v == null ? '—' : v.toLocaleString('en-IN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const ROWS = [
    { key: 'sold', label: 'Sold' },
    { key: 'hedge', label: 'Hedge' },
    { key: 'net', label: 'Net' },
];

/** CE / PE premium sold and hedge cost for the open positions behind the payoff curve. */
export default function PremiumStrip({ premium }) {
    const columns = [
        { label: 'CE', side: premium.CE },
        { label: 'PE', side: premium.PE },
        { label: 'Both', side: premium.total },
    ];
    return (
        <section className="payoff-card" aria-label="Premium">
            <h4 className="payoff-card__title">Premium <span>points, ₹</span></h4>
            <table className="payoff-table payoff-table--premium">
                <thead>
                    <tr>
                        <th scope="col"><span className="sr-only">Leg</span></th>
                        {columns.map(({ label }) => <th key={label} scope="col">{label}</th>)}
                    </tr>
                </thead>
                <tbody>
                    {ROWS.map(({ key, label }) => (
                        <tr key={key} className={key === 'net' ? 'payoff-table__total' : ''}>
                            <th scope="row">{label}</th>
                            {columns.map(({ label: col, side }) => (
                                <td key={col}>
                                    {fmtPoints(side[key].points)}
                                    <small>{formatInr(side[key].rupees)}</small>
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>
        </section>
    );
}
