import { useEffect, useRef, useState } from 'react';
import { DESK_ROOT } from '../config/deskApi';

const RECONNECT_MS = 4000;

export function alertWsUrl() {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${DESK_ROOT}/ws/alerts`;
}

export function alertsUrl() {
  return `${DESK_ROOT}/api/alerts/recent`;
}

/**
 * One socket for the alert module. Silent events are sound only.
 * Message alerts are RMS, broker rejection, position mismatch, and PnL mismatch.
 * A cleared event removes the messages of a mismatch that has closed.
 */
export function useAlertSocket() {
  const [messages, setMessages] = useState([]);
  const [soundEvent, setSoundEvent] = useState(null);
  const seenRef = useRef(new Set());

  useEffect(() => {
    let cancelled = false;
    let socket = null;
    let timer = null;

    const ingest = (event, play) => {
      if (!event || !event.id || seenRef.current.has(event.id)) return;
      seenRef.current.add(event.id);
      if (event.kind === 'cleared') {
        const gone = new Set(event.clears || []);
        setMessages((prev) => prev.filter((item) => !gone.has(item.id)));
        return;
      }
      if (play) {
        setSoundEvent({ id: event.id, kind: event.kind, at: Date.now() });
      }
      if (!event.silent) {
        setMessages((prev) => [event, ...prev].slice(0, 100));
      }
    };

    const loadRecent = async () => {
      try {
        const response = await fetch(alertsUrl(), { credentials: 'same-origin' });
        if (!response.ok) return;
        const body = await response.json();
        for (const event of body.alerts || []) {
          ingest(event, false);
        }
      } catch {
        /* alert service down */
      }
    };

    const open = () => {
      if (cancelled) return;
      socket = new WebSocket(alertWsUrl());
      socket.onmessage = (message) => {
        try {
          ingest(JSON.parse(message.data), true);
        } catch {
          /* ignore non-json */
        }
      };
      socket.onclose = () => {
        if (cancelled) return;
        timer = window.setTimeout(open, RECONNECT_MS);
      };
    };

    loadRecent().finally(() => {
      if (!cancelled) open();
    });

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
      if (socket) socket.close();
    };
  }, []);

  const dismiss = (ids) => {
    const drop = new Set(ids);
    setMessages((prev) => prev.filter((item) => !drop.has(item.id)));
  };

  return { messages, soundEvent, dismiss };
}
