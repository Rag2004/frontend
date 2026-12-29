import { useCallback, useRef, useState } from 'react';
import { API, deskFetch } from '../config/deskApi';
import { SPREAD_INDEXES } from '../lib/spreadMargin';
import { useApiPoll } from './useApiPoll';

const CONFIG_URL = `${API}/portfolio/config`;

function readCosts(config) {
  return Object.fromEntries(
    SPREAD_INDEXES.map(({ costKey }) => [costKey, Number(config?.[costKey]) > 0 ? Number(config[costKey]) : null])
  );
}

/** Desk-wide margin cost per spread, stored on the server and shared by everyone on the desk. */
export function useSpreadMargin() {
  const [costs, setCosts] = useState({});
  const [loadFailed, setLoadFailed] = useState(false);
  // Bumped by every save so a slower, older read cannot put the previous cost back.
  const versionRef = useRef(0);

  useApiPoll(async () => {
    const version = versionRef.current;
    try {
      const res = await deskFetch(CONFIG_URL);
      if (!res.ok) throw new Error('portfolio config');
      const next = readCosts(await res.json());
      if (version !== versionRef.current) return;
      setCosts(next);
      setLoadFailed(false);
    } catch {
      if (version === versionRef.current) setLoadFailed(true);
    }
  }, 30000);

  /** Resolves true only when the server returns the value that was sent. */
  const saveCost = useCallback(async (costKey, value) => {
    versionRef.current += 1;
    try {
      const res = await deskFetch(CONFIG_URL, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [costKey]: value }),
      });
      if (!res.ok) return false;
      const saved = readCosts(await res.json())[costKey];
      if (saved !== value) return false;
      setCosts((prev) => ({ ...prev, [costKey]: saved }));
      setLoadFailed(false);
      return true;
    } catch {
      return false;
    } finally {
      versionRef.current += 1;
    }
  }, []);

  return { costs, loadFailed, saveCost };
}
