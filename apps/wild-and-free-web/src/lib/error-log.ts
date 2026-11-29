import { supabase } from './supabase';

const RATE_KEY = 'wg-error-log-times';
const MAX_PER_MINUTE = 10;

function canLog(): boolean {
  try {
    const now = Date.now();
    const times = (JSON.parse(sessionStorage.getItem(RATE_KEY) || '[]') as number[])
      .filter((time) => now - time < 60_000);
    if (times.length >= MAX_PER_MINUTE) return false;
    times.push(now);
    sessionStorage.setItem(RATE_KEY, JSON.stringify(times));
    return true;
  } catch {
    return true;
  }
}

export type ErrorLogEntry = {
  path?: string;
  status?: number;
  message?: string;
  stack?: string;
};

/** Registra un error de cliente en public.error_logs (visible desde el ERP). */
export function logError(entry: ErrorLogEntry): void {
  if (typeof window === 'undefined' || !canLog()) return;

  const path = entry.path || `${window.location.pathname}${window.location.search}`;

  void (async () => {
    try {
      await supabase.from('error_logs').insert({
        path: String(path).slice(0, 500),
        status: Number(entry.status) || 500,
        message: String(entry.message || '').slice(0, 800),
        stack: String(entry.stack || '').slice(0, 2000),
        user_agent: String(navigator.userAgent || '').slice(0, 300),
        referrer: String(document.referrer || '').slice(0, 300),
      });
    } catch {
      // La tabla puede no existir todavía; no rompemos la página.
    }
  })();
}

/** Engancha errores globales una sola vez. */
export function installErrorLogger(): void {
  if (typeof window === 'undefined') return;
  const w = window as any;
  if (w.__wgErrorLogger) return;
  w.__wgErrorLogger = true;

  window.addEventListener('error', (event) => {
    if (!event.message) return;
    logError({
      status: 500,
      message: event.message,
      stack: `${event.filename || ''}:${event.lineno || 0}:${event.colno || 0}`,
    });
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason: any = event.reason;
    logError({
      status: 500,
      message: reason?.message || String(reason || 'Unhandled rejection'),
      stack: reason?.stack || '',
    });
  });
}
