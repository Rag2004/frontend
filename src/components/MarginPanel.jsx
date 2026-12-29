import { useState } from 'react';
import { formatInr } from '../lib/formatInr';
import { Input } from './ui/Input';

const fmtLots = (v) => v.toLocaleString('en-IN', { maximumFractionDigits: 2 });

const STATUS_TEXT = {
    saving: 'Saving…',
    saved: 'Saved for the desk',
    failed: 'Not saved. Press Enter to try again.',
    invalid: 'Enter an amount above 0',
};

/** Saves on Enter or blur. An unsaved or rejected value stays in the box. */
function CostInput({ name, cost, onSave }) {
    const [draft, setDraft] = useState(null);
    const [status, setStatus] = useState(null);
    const isError = status === 'failed' || status === 'invalid';
    const statusId = `spread-cost-${name}`;

    const commit = async () => {
        if (draft == null || status === 'saving') return;
        const text = draft.replace(/[,\s₹]/g, '');
        const value = text === '' ? null : Number(text);
        if (value === cost) {
            setDraft(null);
            setStatus(null);
            return;
        }
        if (value != null && !(value > 0 && Number.isFinite(value))) {
            setStatus('invalid');
            return;
        }
        setStatus('saving');
        const ok = await onSave(value);
        setStatus(ok ? 'saved' : 'failed');
        if (ok) setDraft(null);
    };

    return (
        <div>
            <label className="payoff-cost">
                <span>{name} cost per spread</span>
                <span className="payoff-cost__box">
                    <span aria-hidden="true">₹</span>
                    <Input
                        inputMode="decimal"
                        placeholder="Enter cost"
                        className="text-right font-mono"
                        value={draft ?? (cost == null ? '' : cost.toLocaleString('en-IN'))}
                        readOnly={status === 'saving'}
                        aria-invalid={isError}
                        aria-describedby={statusId}
                        onChange={(e) => { setDraft(e.target.value); setStatus(null); }}
                        onBlur={commit}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') commit();
                            if (e.key === 'Escape') { setDraft(null); setStatus(null); }
                        }}
                    />
                </span>
            </label>
            <div id={statusId} role="status" className={`payoff-cost__status ${isError ? 'payoff-cost__status--error' : ''}`}>
                {STATUS_TEXT[status] || ''}
            </div>
        </div>
    );
}

/** Margin deployed = spreads x cost per spread, one input for each index with open positions. */
export default function MarginPanel({ margin, loadFailed, onSaveCost }) {
    const { indexes, total, unknownStrategies } = margin;
    return (
        <section className="payoff-card" aria-label="Margin calculator">
            <h4 className="payoff-card__title">Margin</h4>
            {indexes.map((index) => (
                <div key={index.scrip} className="payoff-margin-index">
                    <CostInput name={index.name} cost={index.cost} onSave={(v) => onSaveCost(index.costKey, v)} />
                    <div className="payoff-row">
                        <span>
                            CE <b>{fmtLots(index.CE.spreads)}</b> + PE <b>{fmtLots(index.PE.spreads)}</b> = <b>{fmtLots(index.spreads)}</b> spreads
                        </span>
                        <b>{index.margin == null ? '—' : formatInr(index.margin)}</b>
                    </div>
                </div>
            ))}
            <div className="payoff-row payoff-row--total">
                <span>Total margin</span>
                <b>{total.margin == null ? 'Enter cost' : formatInr(total.margin)}</b>
            </div>
            {total.unhedged > 0 && (
                <p className="payoff-note">
                    {fmtLots(total.unhedged)} sold {total.unhedged === 1 ? 'lot has' : 'lots have'} no hedge and {total.unhedged === 1 ? 'is' : 'are'} not in this total.
                </p>
            )}
            {unknownStrategies.length > 0 && (
                <p className="payoff-note">Not counted, index unknown: {unknownStrategies.join(', ')}</p>
            )}
            {loadFailed && <p className="payoff-note">Could not load the saved cost.</p>}
        </section>
    );
}
