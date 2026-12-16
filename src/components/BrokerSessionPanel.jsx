import { useCallback, useEffect, useState } from 'react';
import { ChevronDown, LogOut, RefreshCw } from 'lucide-react';
import { API, deskFetch } from '../config/deskApi';
import { cn } from '../lib/utils';
import { Badge, Button, Card, Input, Skeleton } from './ui';

const POLL_MS = 15000;
// The backend waits up to 25 seconds for the broker.
const REQUEST_TIMEOUT_MS = 40000;

function timeIST(iso) {
  const date = iso ? new Date(iso) : null;
  if (!date || Number.isNaN(date.getTime())) return '—';
  return `${date.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })} IST`.replace(/\b(am|pm)\b/, (part) => part.toUpperCase());
}

/** One label for the whole page, worked out from the status the backend returns. */
function describe(status) {
  if (status.state === 'active') return { label: 'Logged in', variant: 'success' };
  if (!status.has_credentials) return { label: 'Setup needed', variant: 'warning' };
  if (status.login_allowed) return { label: 'Login needed', variant: 'warning' };
  if (!status.market_open_today) return { label: 'Market closed', variant: 'default' };
  return { label: 'Logged out for the day', variant: 'default' };
}

async function send(path, payload) {
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await deskFetch(`${API}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload ?? {}),
      signal: abort.signal,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(
        typeof body.detail === 'string' ? body.detail : `Request failed (${response.status})`
      );
    }
    return body;
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('No reply in time. Check the status before trying again.');
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function Notice({ tone = 'muted', children }) {
  return (
    <p
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'm-0 text-sm',
        tone === 'danger' && 'text-desk-negative',
        tone === 'success' && 'text-desk-positive',
        tone === 'muted' && 'text-desk-muted'
      )}
    >
      {children}
    </p>
  );
}

function TotpForm({ broker, busy, hint, onSubmit }) {
  const [totp, setTotp] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (totp.length !== 6 || busy) return;
    await onSubmit(totp);
    // A code works once, so clear it after a refusal too.
    setTotp('');
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor="broker-totp" className="text-sm text-desk-text">
        {broker} authenticator code
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Input
          id="broker-totp"
          className="h-12 w-48 text-center font-mono text-xl tracking-[0.3em]"
          value={totp}
          onChange={(event) => setTotp(event.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          disabled={busy}
        />
        <Button
          type="submit"
          variant="primary"
          className="h-12 px-6"
          disabled={busy || totp.length !== 6}
        >
          {busy ? 'Logging in…' : 'Log in'}
        </Button>
      </div>
      {hint ? <Notice>{hint}</Notice> : null}
    </form>
  );
}

function Detail({ label, children }) {
  return (
    <div>
      <dt className="text-xs text-desk-muted">{label}</dt>
      <dd className="m-0 mt-0.5 font-mono text-sm text-desk-text">{children}</dd>
    </div>
  );
}

function ActiveSession({ status, busy, logoutWarning, onLogout }) {
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col gap-4">
      <dl className="m-0 flex flex-wrap gap-x-10 gap-y-3">
        <Detail label="Client ID">{status.client_id || '—'}</Detail>
        <Detail label="Logged in at">{timeIST(status.logged_in_at)}</Detail>
        {status.logs_out_at ? (
          <Detail label="Logs out at">{timeIST(status.logs_out_at)}</Detail>
        ) : null}
      </dl>
      {confirming ? (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-sm text-desk-warning">{logoutWarning}</p>
          <div className="flex gap-2">
            <Button variant="danger" size="sm" disabled={busy} onClick={onLogout}>
              Log out now
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={() => setConfirming(false)}>
              Stay logged in
            </Button>
          </div>
        </div>
      ) : (
        <div>
          <Button size="sm" onClick={() => setConfirming(true)}>
            <LogOut className="h-3.5 w-3.5" aria-hidden />
            Log out
          </Button>
        </div>
      )}
    </div>
  );
}

function AccountSetup({ fields, saved, savedClientId, busy, onSave }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({});
  const expanded = open || !saved;
  const complete = saved
    ? fields.some((field) => values[field.name]?.trim())
    : fields.every((field) => values[field.name]?.trim());

  const submit = async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(
      fields.map((field) => [field.name, (values[field.name] || '').trim()])
    );
    // The client ID is not secret, so an unchanged one can be sent again.
    if (!payload.client_id && savedClientId) payload.client_id = savedClientId;
    if (await onSave(payload)) {
      setValues({});
      setOpen(false);
    }
  };

  return (
    <section className="border-0 border-t border-solid border-desk-border pt-4">
      {saved ? (
        <button
          type="button"
          className="flex w-full items-center justify-between bg-transparent p-0 text-left text-sm text-desk-muted hover:bg-transparent hover:text-desk-text"
          aria-expanded={expanded}
          aria-controls="broker-setup"
          onClick={() => setOpen((current) => !current)}
        >
          Account setup
          <ChevronDown
            className={cn('h-4 w-4 transition-transform', expanded && 'rotate-180')}
            aria-hidden
          />
        </button>
      ) : (
        <h3 className="m-0 text-sm font-semibold text-desk-text">Account setup</h3>
      )}
      {expanded ? (
        <form id="broker-setup" onSubmit={submit} className="mt-3 flex flex-col gap-4">
          <p className="m-0 text-sm text-desk-muted">
            {saved
              ? 'Fill in only what changed. Blank fields keep their saved value.'
              : 'Save these once. After that you only enter the code each morning.'}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => (
              <label key={field.name} className="flex flex-col gap-1 text-sm text-desk-text">
                {field.label}
                <Input
                  type={field.secret ? 'password' : 'text'}
                  inputMode={field.numeric ? 'numeric' : undefined}
                  autoComplete={field.secret ? 'new-password' : 'off'}
                  value={values[field.name] || ''}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [field.name]: event.target.value }))
                  }
                />
              </label>
            ))}
          </div>
          <div>
            <Button type="submit" disabled={busy || !complete}>
              Save
            </Button>
          </div>
        </form>
      ) : null}
    </section>
  );
}

/**
 * Daily login for one broker.
 * `paths` holds the status, login, logout and credentials endpoints.
 */
export function BrokerSessionPanel({
  broker,
  purpose,
  paths,
  fields,
  logoutWarning,
  savedClientId,
}) {
  const [status, setStatus] = useState(null);
  const [unreachable, setUnreachable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const { status: statusPath } = paths;

  const load = useCallback(async () => {
    try {
      const response = await deskFetch(`${API}${statusPath}`);
      if (!response.ok) throw new Error(String(response.status));
      setStatus(await response.json());
      setUnreachable(false);
    } catch {
      setUnreachable(true);
    }
  }, [statusPath]);

  useEffect(() => {
    load();
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [load]);

  const run = async (path, payload, done) => {
    // Shown only while the session stays in this state, so it cannot outlive a login or logout.
    const state = status?.state;
    setBusy(true);
    setResult(null);
    try {
      await send(path, payload);
      if (done) setResult({ tone: 'success', text: done, state });
      return true;
    } catch (err) {
      setResult({ tone: 'danger', text: err?.message || 'Network error', state });
      return false;
    } finally {
      await load();
      setBusy(false);
    }
  };

  const active = status?.state === 'active';
  const notice = result && result.state === status?.state ? result : null;
  const badge = status ? describe(status) : null;
  const canLogIn = status && !active && status.has_credentials && status.login_allowed;

  return (
    <Card className="max-w-2xl p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="m-0 text-lg font-semibold text-desk-text">{broker}</h2>
          <p className="m-0 mt-0.5 text-sm text-desk-muted">{purpose}</p>
        </div>
        {badge && !unreachable ? <Badge variant={badge.variant}>{badge.label}</Badge> : null}
      </header>

      <div className="mt-6 flex flex-col gap-6">
        {unreachable ? (
          <div className="flex flex-wrap items-center gap-3">
            <Notice tone="danger">Can’t read the {broker} status from the desk.</Notice>
            <Button size="sm" onClick={load}>
              <RefreshCw className="h-3.5 w-3.5" aria-hidden />
              Try again
            </Button>
          </div>
        ) : null}

        {!status && !unreachable ? <Skeleton className="h-12 w-64" /> : null}

        {active ? (
          <ActiveSession
            status={status}
            busy={busy}
            logoutWarning={logoutWarning}
            onLogout={() => run(paths.logout)}
          />
        ) : null}

        {canLogIn ? (
          <TotpForm
            broker={broker}
            busy={busy}
            hint={status.login_message}
            onSubmit={(totp) => run(paths.login, { totp })}
          />
        ) : null}

        {status && !active && status.has_credentials && !status.login_allowed ? (
          <Notice>{status.login_message}</Notice>
        ) : null}

        {notice ? <Notice tone={notice.tone}>{notice.text}</Notice> : null}
        {!notice && canLogIn && status.last_error ? (
          <Notice tone="danger">Last attempt: {status.last_error}</Notice>
        ) : null}

        {status ? (
          <AccountSetup
            fields={fields}
            saved={Boolean(status.has_credentials)}
            savedClientId={savedClientId?.(status)}
            busy={busy}
            onSave={(payload) => run(paths.credentials, payload, 'Account details saved.')}
          />
        ) : null}
      </div>
    </Card>
  );
}
