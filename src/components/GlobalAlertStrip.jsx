import { AlertTriangle, AlertOctagon, ShieldAlert, WifiOff } from 'lucide-react';
import { cn } from '../lib/utils';

function formatTime(d) {
  if (!d) return '—';
  try {
    return d.toLocaleTimeString('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });
  } catch {
    return '—';
  }
}

/** One line for the strip: what was blocked and which order. The bell has the full text. */
function rmsText(items) {
  const { title, message } = items[0];
  const order = String(message || '').split('\n')[0];
  const text = [title, order].filter(Boolean).join(' · ') || 'RMS rejected an order';
  return items.length > 1 ? `${text} (+${items.length - 1} more)` : text;
}

function withCount(items, fallback) {
  const text = items[0].message || fallback;
  return items.length > 1 ? `${text} (+${items.length - 1} more)` : text;
}

/**
 * @param {object} props
 * @param {object | null} props.risk
 * @param {object | null} props.health
 * @param {object | null} props.connectivity
 * @param {object | null} props.alertMessages — alert module messages (RMS, broker, position, PnL)
 * @param {Date | null} props.lastUpdated
 */
export function GlobalAlertStrip({ risk, health, connectivity, alertMessages, lastUpdated }) {
  const lines = [];

  const backendDown = connectivity?.backend === 'error' || !connectivity;
  if (backendDown) {
    lines.push({
      key: 'backend',
      icon: WifiOff,
      tone: 'danger',
      text: 'Backend unreachable — check connectivity and proxy.',
    });
  }

  if (risk?.emergency_env_halt) {
    lines.push({
      key: 'env-halt',
      icon: AlertOctagon,
      tone: 'danger',
      text: 'EMERGENCY_TRADING_HALT is set in environment.',
    });
  }

  if (risk?.trading_halted) {
    lines.push({
      key: 'halt',
      icon: ShieldAlert,
      tone: 'warning',
      text: 'Trading halt active — new entries blocked; kill-switch may apply.',
    });
  }

  const blocked = risk?.stale_session?.current_blocked || [];
  if (Array.isArray(blocked) && blocked.length > 0) {
    lines.push({
      key: 'stale',
      icon: AlertTriangle,
      tone: 'warning',
      text: `Stale session carryover — new entries blocked for: ${blocked.join(', ')}`,
    });
  }

  const carry = health?.stale_session_carryover_legs ?? risk?.stale_session?.carryover_count;
  if (typeof carry === 'number' && carry > 0 && !lines.find((l) => l.key === 'stale')) {
    lines.push({
      key: 'stale-legs',
      icon: AlertTriangle,
      tone: 'warning',
      text: `${carry} prior-day intraday leg(s) open — close before new entries.`,
    });
  }

  const integ = health?.integrity_issue_count ?? risk?.integrity?.issues?.length ?? 0;
  if (typeof integ === 'number' && integ > 0) {
    lines.push({
      key: 'integrity',
      icon: AlertTriangle,
      tone: 'warning',
      text: `${integ} integrity issue(s) reported — review Setup & Risk.`,
    });
  }

  const messages = Array.isArray(alertMessages) ? alertMessages : [];
  const positions = messages.filter((item) => item.kind === 'position_mismatch');
  const brokerItems = messages.filter((item) => item.kind === 'broker_reject');
  const pnl = messages.find((item) => item.kind === 'pnl_mismatch');
  const rmsItems = messages.filter((item) => item.kind === 'rms');
  if (brokerItems.length > 0) {
    lines.push({
      key: 'broker-reject',
      icon: AlertOctagon,
      tone: 'danger',
      text: `Broker rejected: ${withCount(brokerItems, 'order')}`,
    });
  }
  if (positions.length > 0) {
    lines.push({
      key: 'position-mismatch',
      icon: AlertOctagon,
      tone: 'danger',
      text: `Position mismatch: ${withCount(positions, 'open')}`,
    });
  }
  if (pnl) {
    lines.push({
      key: 'pnl-mismatch',
      icon: AlertOctagon,
      tone: 'warning',
      text: pnl.message || 'PnL mismatch',
    });
  }
  if (rmsItems.length > 0) {
    lines.push({
      key: 'rms',
      icon: AlertTriangle,
      tone: 'warning',
      text: rmsText(rmsItems),
    });
  }

  if (lines.length === 0) return null;

  return (
    <div
      className="border-b border-[var(--border)] bg-[rgba(15,23,42,0.98)] px-4 py-2"
      role="region"
      aria-label="Operational alerts"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.75rem]">
        {lines.map(({ key, icon: Icon, tone, text }) => (
          <div
            key={key}
            className={cn(
              'flex items-center gap-1.5 font-sans',
              tone === 'danger' && 'text-red-300',
              tone === 'warning' && 'text-amber-200'
            )}
          >
            <Icon className="h-3.5 w-3.5 shrink-0 opacity-90" aria-hidden />
            <span>{text}</span>
          </div>
        ))}
        <span className="ml-auto font-mono text-[0.65rem] text-[var(--text-muted)] tabular-nums">
          Data sync {formatTime(lastUpdated)} IST
        </span>
      </div>
    </div>
  );
}
