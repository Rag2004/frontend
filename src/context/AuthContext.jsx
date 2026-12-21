import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { API } from '../config/deskApi';

const RECHECK_MS = 60_000;
const RETRY_MS = 5_000;

const AuthContext = createContext(null);

/** Null means the session has ended. Throws when the backend gives no usable answer. */
async function getSession(path) {
  const res = await fetch(`${API}/auth/${path}`, { credentials: 'include', cache: 'no-store' });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`auth/${path} ${res.status}`);
  return res.json();
}

function toMs(value) {
  const ms = Date.parse(value || '');
  return Number.isNaN(ms) ? null : ms;
}

async function loadSession() {
  const status = await getSession('status');
  if (!status) throw new Error('auth/status 401');
  const session = {
    authRequired: Boolean(status.auth_required),
    setupRequired: Boolean(status.setup_auth_required),
    user: null,
    setupAuthenticated: false,
    endsAt: null,
  };
  if (!session.authRequired) return session;

  const me = await getSession('me');
  const who = me?.authenticated ? me.user || me.email : null;
  if (!who) return session;
  session.user = who;

  const setup = await getSession('setup-me');
  session.setupAuthenticated = Boolean(setup?.setup_authenticated);

  // Check again at whichever session ends first.
  const ends = [toMs(me.expires_at), session.setupAuthenticated ? toMs(setup.expires_at) : null];
  const known = ends.filter((ms) => ms !== null);
  session.endsAt = known.length ? Math.min(...known) : null;
  return session;
}

export function AuthProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);
  const [setupAuthRequired, setSetupAuthRequired] = useState(false);
  const [user, setUser] = useState(null);
  const [setupAuthenticated, setSetupAuthenticated] = useState(false);
  const [endsAt, setEndsAt] = useState(null);
  const checkSeq = useRef(0);
  const appliedSeq = useRef(0);

  const refreshMe = useCallback(async () => {
    checkSeq.current += 1;
    const seq = checkSeq.current;
    let next;
    try {
      next = await loadSession();
    } catch {
      // Backend unreachable or restarting: keep the current login state and check again later.
      return;
    }
    // A slow answer from before a login must not overwrite the answer from after it.
    if (seq < appliedSeq.current) return;
    appliedSeq.current = seq;
    setAuthRequired(next.authRequired);
    setSetupAuthRequired(next.setupRequired);
    setUser(next.user);
    setSetupAuthenticated(next.setupAuthenticated);
    setEndsAt(next.endsAt);
    setReady(true);
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  // Before the first answer the page shows "Loading", so retry sooner.
  useEffect(() => {
    const timer = window.setInterval(refreshMe, ready ? RECHECK_MS : RETRY_MS);
    return () => window.clearInterval(timer);
  }, [ready, refreshMe]);

  // Timers stop while a laptop sleeps, so check again when the page comes back.
  useEffect(() => {
    const onWake = () => {
      if (document.visibilityState === 'visible') refreshMe();
    };
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    return () => {
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
    };
  }, [refreshMe]);

  useEffect(() => {
    if (!endsAt) return undefined;
    const wait = Math.max(0, endsAt - Date.now()) + 1000;
    const timer = window.setTimeout(refreshMe, wait);
    return () => window.clearTimeout(timer);
  }, [endsAt, refreshMe]);

  const logout = useCallback(async () => {
    try {
      await fetch(`${API}/auth/logout`, { method: 'POST', credentials: 'include' });
    } catch {
      /* ignore */
    }
    setUser(null);
    setSetupAuthenticated(false);
    await refreshMe();
  }, [refreshMe]);

  const value = useMemo(
    () => ({
      ready,
      authRequired,
      setupAuthRequired,
      user,
      setupAuthenticated,
      refreshMe,
      logout,
      isAuthenticated: !authRequired || Boolean(user),
      isSetupAuthenticated: !setupAuthRequired || setupAuthenticated,
    }),
    [ready, authRequired, setupAuthRequired, user, setupAuthenticated, refreshMe, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
