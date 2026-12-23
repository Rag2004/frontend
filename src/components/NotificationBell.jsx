import { useEffect, useRef, useState } from 'react';
import { Bell, AlertTriangle, AlertOctagon, Volume2, VolumeX } from 'lucide-react';
import { DESK_ROOT } from '../config/deskApi';

const SOUND_KEY = 'desk_alert_sound_on';

const SOUND_FILE = {
  entry_exit: 'entry-exit.mp3',
  target: 'target.mp3',
  sl: 'sl.mp3',
  rms: 'broker-rms.mp3',
  broker_reject: 'broker-rms.mp3',
  position_mismatch: 'broker-rms.mp3',
  pnl_mismatch: 'broker-rms.mp3',
};

function soundSrc(kind) {
  const file = SOUND_FILE[kind];
  if (!file) return '';
  return `${DESK_ROOT}/sounds/${file}`;
}

function formatTime(ts) {
  const at = new Date(ts || '');
  if (Number.isNaN(at.getTime())) return '';
  return at.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function playFile(audioRef, src) {
  if (!src) return;
  try {
    if (!audioRef.current || audioRef.current.src !== new URL(src, window.location.href).href) {
      const audio = new Audio(src);
      audio.preload = 'auto';
      audioRef.current = audio;
    }
    audioRef.current.currentTime = 0;
    const played = audioRef.current.play();
    if (played && typeof played.catch === 'function') {
      played.catch(() => {});
    }
  } catch {
    /* autoplay may be blocked until a user gesture */
  }
}

/**
 * Message rows are only RMS, broker rejection, position mismatch, and PnL mismatch.
 * Entry, exit, target, and stop-loss play a sound and do not appear here.
 *
 * @param {{ alertMessages: any[], soundEvent: any, onDismiss?: (ids: string[]) => void }} props
 */
export function NotificationBell({ alertMessages, soundEvent, onDismiss }) {
  const [open, setOpen] = useState(false);
  const [hasNew, setHasNew] = useState(false);
  const [soundOn, setSoundOn] = useState(() => {
    try {
      return localStorage.getItem(SOUND_KEY) === '1';
    } catch {
      return false;
    }
  });
  const audioRef = useRef(null);
  const unlockedRef = useRef(false);
  const lastSoundId = useRef('');
  const prevTotal = useRef(0);

  const notifications = (alertMessages || []).filter((item) => item && item.silent === false);
  const total = notifications.length;
  const rmsCount = notifications.filter((item) => item.kind === 'rms').length;
  const brokerCount = notifications.filter((item) => item.kind === 'broker_reject').length;
  const positionCount = notifications.filter((item) => item.kind === 'position_mismatch').length;
  const pnlCount = notifications.filter((item) => item.kind === 'pnl_mismatch').length;

  useEffect(() => {
    if (total > prevTotal.current) setHasNew(true);
    prevTotal.current = total;
  }, [total]);

  useEffect(() => {
    if (!soundEvent || !soundEvent.id || soundEvent.id === lastSoundId.current) return;
    lastSoundId.current = soundEvent.id;
    if (!soundOn) return;
    playFile(audioRef, soundSrc(soundEvent.kind));
  }, [soundEvent, soundOn]);

  const hasAny = total > 0;

  const handleToggle = () => {
    setOpen((value) => !value);
    setHasNew(false);
  };

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    try {
      localStorage.setItem(SOUND_KEY, next ? '1' : '0');
    } catch {
      /* ignore */
    }
    if (next) {
      unlockedRef.current = true;
      playFile(audioRef, soundSrc('rms'));
    }
  };

  const dismissIds = (ids) => {
    if (typeof onDismiss === 'function') onDismiss(ids);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={handleToggle}
        className={`inline-flex items-center rounded-full border border-desk-border px-2 py-1 text-[0.75rem] text-desk-muted hover:bg-white/5 ${
          !hasAny ? 'opacity-60' : ''
        }`}
        aria-label="Desk notifications"
        aria-haspopup="true"
        aria-expanded={open}
      >
        <Bell className="mr-1 h-3.5 w-3.5" aria-hidden />
        <span>Alerts</span>
        {total > 0 && (
          <span
            className={`ml-1 inline-flex min-w-[1.1rem] items-center justify-center rounded-full bg-amber-500 px-1 text-[0.7rem] font-mono text-slate-950 tabular-nums ${
              hasNew ? 'animate-pulse' : ''
            }`}
          >
            {total}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 z-20 mt-1 w-96 max-w-[90vw] rounded-desk-md border border-desk-border bg-[rgba(15,23,42,0.98)] p-2 shadow-xl">
          <div className="mb-1 flex items-center justify-between gap-2 text-[0.7rem] text-desk-muted">
            <span>Recent desk alerts</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleSound}
                className="inline-flex items-center gap-1 rounded border border-desk-border px-1.5 py-0.5 hover:bg-white/5"
                title={soundOn ? 'Sound on' : 'Sound off'}
              >
                {soundOn ? (
                  <Volume2 className="h-3 w-3" aria-hidden />
                ) : (
                  <VolumeX className="h-3 w-3" aria-hidden />
                )}
                <span>{soundOn ? 'Sound on' : 'Sound off'}</span>
              </button>
              {hasAny && (
                <button
                  type="button"
                  onClick={() => dismissIds(notifications.map((item) => item.id))}
                  className="rounded border border-desk-border px-1.5 py-0.5 hover:bg-white/5"
                >
                  Dismiss all
                </button>
              )}
            </div>
          </div>
          <div className="mb-1 text-[0.65rem] text-desk-muted">
            {hasAny
              ? `RMS ${rmsCount} · Broker ${brokerCount} · Pos ${positionCount} · PnL ${pnlCount}`
              : 'No alerts right now.'}
          </div>
          <div className="max-h-72 space-y-1 overflow-auto pr-1 text-[0.75rem]">
            {notifications.map((item) => (
              <div
                key={item.id}
                className="flex items-start gap-2 rounded-desk-sm bg-slate-900/80 px-2 py-1.5"
              >
                {item.kind === 'rms' ? (
                  <AlertTriangle className="mt-[2px] h-3.5 w-3.5 text-amber-300" aria-hidden />
                ) : (
                  <AlertOctagon className="mt-[2px] h-3.5 w-3.5 text-red-300" aria-hidden />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 break-words font-semibold">{item.title}</span>
                    <span className="shrink-0 font-mono text-[0.65rem] text-desk-muted tabular-nums">
                      {formatTime(item.ts)}
                    </span>
                  </div>
                  <div className="mt-0.5 whitespace-pre-line break-words text-[0.72rem] text-slate-100">
                    {item.message}
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissIds([item.id])}
                    className="mt-1 rounded border border-desk-border px-1.5 py-0.5 text-[0.65rem] text-desk-muted hover:bg-white/5"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
