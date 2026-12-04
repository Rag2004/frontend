import { useEffect, useRef, useState } from 'react';

/**
 * Checkbox list of algos. Empty selection means the chart stays on the book lines only.
 */
export default function AlgoSeriesPicker({ strategies, selected, onChange, labelFor }) {
    const [open, setOpen] = useState(false);
    const rootRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const onDoc = (event) => {
            if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
        };
        document.addEventListener('mousedown', onDoc);
        return () => document.removeEventListener('mousedown', onDoc);
    }, [open]);

    const count = selected.size;
    const label = count === 0 ? 'Algos' : `${count} algo${count === 1 ? '' : 's'}`;

    const toggle = (sid) => {
        const next = new Set(selected);
        if (next.has(sid)) next.delete(sid);
        else next.add(sid);
        onChange(next);
    };

    return (
        <div className="mt-strategy-dd" ref={rootRef} style={{ width: 168 }}>
            <button
                type="button"
                className="mt-strategy-dd__trigger"
                aria-haspopup="true"
                aria-expanded={open}
                disabled={strategies.length === 0}
                onClick={() => setOpen((value) => !value)}
            >
                <span className="mt-strategy-dd__value">{label}</span>
                <span className={`mt-strategy-dd__chev ${open ? 'mt-strategy-dd__chev--open' : ''}`} aria-hidden />
            </button>
            {open && (
                <div className="mt-strategy-dd__panel" role="group" aria-label="Choose algos">
                    <div className="mt-strategy-dd__toolbar">
                        <button type="button" className="mt-btn-text" onClick={() => onChange(new Set())}>
                            None
                        </button>
                    </div>
                    <div className="mt-strategy-dd__list">
                        {strategies.length === 0 ? (
                            <p className="mt-strategy-dd__empty">No algos</p>
                        ) : (
                            strategies.map((sid) => {
                                const checked = selected.has(sid);
                                return (
                                    <label key={sid} className={`mt-strategy-row ${checked ? 'mt-strategy-row--on' : ''}`}>
                                        <input type="checkbox" checked={checked} onChange={() => toggle(sid)} />
                                        <span className="mt-strategy-id">{labelFor(sid)}</span>
                                    </label>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
