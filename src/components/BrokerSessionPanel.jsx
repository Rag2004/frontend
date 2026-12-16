import { useCallback, useEffect, useState } from 'react';
import { LogOut, Pencil, RefreshCw } from 'lucide-react';
import { API, deskFetch } from '../config/deskApi';
import { cn } from '../lib/utils';
import { Badge, Button, Input, Skeleton } from './ui';

const POLL_MS = 15000;
// Set by the backend (login and logout) and by the 9:00 cron job on the server.
const DAY_TIMES = [
  { label: 'Enter the code', value: 'Before 9:00 AM IST' },
  { label: 'Desk restarts', value: '9:00 AM IST' },
  { label: 'Logs out automatically', value: '4:00 PM IST' },
];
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

function Section({ title, action, children }) {
  return (
    <section className="flex flex-col rounded-desk-lg border border-solid border-desk-border bg-desk-card shadow-desk">
      <div className="flex h-12 items-center justify-between gap-3 border-0 border-b border-solid border-desk-border px-5">
        <h2 className="m-0 text-sm font-semibold text-desk-text">{title}</h2>
        {action}
      </div>
      <div className="flex flex-1 flex-col gap-5 p-5">{children}</div>
    </section>
  );
}

/** Label on the left, value on the right, one line each. */
function Rows({ items }) {
  return (
    <dl className="m-0 flex flex-col">
      {items.map(({ label, value, muted }, index) => (
        <div
          key={label}
          className={cn(
            'flex items-center justify-between gap-4 border-0 border-solid border-desk-border py-2.5 first:pt-0 last:pb-0',
            index > 0 && 'border-t'
          )}
        >
          <dt className="text-sm text-desk-muted">{label}</dt>
          <dd
            className={cn(
              'm-0 text-right text-sm',
              muted ? 'text-desk-muted' : 'font-medium tabular-nums text-desk-text'
            )}
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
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
    <form onSubmit={submit} className="flex flex-col gap-3">
      <label htmlFor="broker-totp" className="text-sm text-desk-text">
        6-digit code from your {broker} authenticator
      </label>
      <div className="flex gap-3">
        <Input
          id="broker-totp"
          className="h-12 min-w-0 flex-1 border-solid text-center font-mono text-2xl tracking-[0.4em]"
          value={totp}
          onChange={(event) => setTotp(event.target.value.replace(/\D/g, '').slice(0, 6))}
          inputMode="numeric"
          autoComplete="one-time-code"
          disabled={busy}
        />
        <Button
          type="submit"
          variant="primary"
          className="h-12 w-32 shrink-0"
          disabled={busy || totp.length !== 6}
        >
          {busy ? 'Logging in…' : 'Log in'}
        </Button>
      </div>
      {hint ? <Notice>{hint}</Notice> : null}
    </form>
  );
}

function ActiveSession({ status, busy, logoutWarning, onLogout }) {
  const [confirming, setConfirming] = useState(false);
  const rows = [{ label: 'Logged in at', value: timeIST(status.logged_in_at) }];
  if (status.logs_out_at) {
    rows.push({ label: 'Logs out automatically at', value: timeIST(status.logs_out_at) });
  }
  return (
    <>
      <Rows items={rows} />
      {confirming ? (
        <div className="flex flex-col gap-3">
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
    </>
  );
}

function AccountDetails({ fields, saved, clientId, savedClientId, busy, notice, onSave }) {
  const [editing, setEditing] = useState(false);
  const [values, setValues] = useState({});
  const open = editing || !saved;
  const complete = saved
    ? fields.some((field) => values[field.name]?.trim())
    : fields.every((field) => values[field.name]?.trim());

  const close = () => {
    setValues({});
    setEditing(false);
  };

  const submit = async (event) => {
    event.preventDefault();
    const payload = Object.fromEntries(
      fields.map((field) => [field.name, (values[field.name] || '').trim()])
    );
    // The client ID is not secret, so an unchanged one can be sent again.
    if (!payload.client_id && savedClientId) payload.client_id = savedClientId;
    if (await onSave(payload)) close();
  };

  return (
    <Section
      title="Account details"
      action={
        open ? null : (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            <Pencil className="h-3.5 w-3.5" aria-hidden />
            Edit
          </Button>
        )
      }
    >
      {open ? (
        <form onSubmit={submit} className="flex flex-col gap-5">
          {saved ? null : (
            <Notice>Save these once. After that you only enter the code each morning.</Notice>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => (
              <label key={field.name} className="flex flex-col gap-1.5 text-sm text-desk-muted">
                {field.label}
                <Input
                  className="h-10 border-solid"
                  type={field.secret ? 'password' : 'text'}
                  inputMode={field.numeric ? 'numeric' : undefined}
                  autoComplete={field.secret ? 'new-password' : 'off'}
                  placeholder={saved ? 'Unchanged' : undefined}
                  value={values[field.name] || ''}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [field.name]: event.target.value }))
                  }
                />
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="primary" disabled={busy || !complete}>
              {saved ? 'Save changes' : 'Save'}
            </Button>
            {saved ? (
              <Button variant="ghost" disabled={busy} onClick={close}>
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      ) : (
        <Rows
          items={fields.map((field) =>
            field.name === 'client_id'
              ? { label: field.label, value: clientId || 'Saved' }
              : { label: field.label, value: 'Saved', muted: true }
          )}
        />
      )}
      {notice}
    </Section>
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

  const run = async (path, payload, { area = 'login', done } = {}) => {
    // Shown only while the session stays in this state, so it cannot outlive a login or logout.
    const state = status?.state;
    setBusy(true);
    setResult(null);
    try {
      await send(path, payload);
      if (done) setResult({ tone: 'success', text: done, state, area });
      return true;
    } catch (err) {
      setResult({ tone: 'danger', text: err?.message || 'Network error', state, area });
      return false;
    } finally {
      await load();
      setBusy(false);
    }
  };

  const active = status?.state === 'active';
  const notice = result && result.state === status?.state ? result : null;
  const noticeFor = (area) =>
    notice?.area === area ? <Notice tone={notice.tone}>{notice.text}</Notice> : null;
  const badge = status ? describe(status) : null;
  const canLogIn = status && !active && status.has_credentials && status.login_allowed;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="m-0 text-xl font-semibold text-desk-text">{broker}</h1>
        {badge && !unreachable ? <Badge variant={badge.variant}>{badge.label}</Badge> : null}
        <p className="m-0 w-full text-sm text-desk-muted">{purpose}</p>
      </header>

      {unreachable ? (
        <div className="flex flex-wrap items-center gap-3">
          <Notice tone="danger">Can’t read the {broker} status from the desk.</Notice>
          <Button size="sm" onClick={load}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden />
            Try again
          </Button>
        </div>
      ) : null}

      {!status && !unreachable ? <Skeleton className="h-48 w-full" /> : null}

      {status ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title="Today’s login">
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

            {!active && !status.has_credentials ? (
              <Notice>
                Save your account details first. The code box appears here after that.
              </Notice>
            ) : null}

            {!active && status.has_credentials && !status.login_allowed ? (
              <p className="m-0 text-sm text-desk-text">{status.login_message}</p>
            ) : null}

            {noticeFor('login')}
            {!notice && canLogIn && status.last_error ? (
              <Notice tone="danger">Last attempt: {status.last_error}</Notice>
            ) : null}

            {active ? null : <Rows items={DAY_TIMES} />}
          </Section>

          <AccountDetails
            fields={fields}
            saved={Boolean(status.has_credentials)}
            clientId={status.client_id}
            savedClientId={savedClientId?.(status)}
            busy={busy}
            notice={noticeFor('details')}
            onSave={(payload) =>
              run(paths.credentials, payload, { area: 'details', done: 'Account details saved.' })
            }
          />
        </div>
      ) : null}
    </div>
  );
}
