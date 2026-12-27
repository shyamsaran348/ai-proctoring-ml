import React, { useEffect, useState } from 'react';
import { BellOff } from 'lucide-react';
import { Button, Card, CardHeader, EmptyState } from '../ui';
import { cx } from '../ui/format';

const STATUS = {
  live: { dot: 'bg-green-600', label: 'Live' },
  connecting: { dot: 'bg-amber-500', label: 'Connecting…' },
  disconnected: { dot: 'bg-red-600', label: 'Disconnected' },
};

function Signal({ label, value, bad }) {
  return (
    <div className="min-w-0">
      <div className="h-1 overflow-hidden rounded-full bg-stone-100">
        <div className={cx('h-full rounded-full', bad ? 'bg-red-600' : 'bg-stone-400')} style={{ width: `${Math.round((value || 0) * 100)}%` }} />
      </div>
      <p className="mt-1 text-[11px] text-stone-500">{label}</p>
    </div>
  );
}

export default function LiveAlertStream({ onDeepDive }) {
  const [alerts, setAlerts] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState('connecting');

  useEffect(() => {
    // Same base as the axios client: '/api/' goes through the Vite proxy in dev and is
    // same-origin when Django serves the built SPA, so the session cookie is sent.
    const baseURL = import.meta.env.VITE_API_URL || '/api/';
    const sseURL = `${baseURL.replace(/\/+$/, '')}/proctoring_pulse/`;
    let pulse;
    try {
      pulse = new EventSource(sseURL, { withCredentials: true });
      pulse.onopen = () => setConnectionStatus('live');
      pulse.onerror = () => {
        // EventSource retries on its own (server sends `retry: 5000`); only CLOSED is terminal.
        setConnectionStatus(pulse.readyState === EventSource.CLOSED ? 'disconnected' : 'connecting');
      };
      pulse.addEventListener('risk_alert', (e) => {
        try {
          const dataArray = JSON.parse(e.data);
          if (dataArray?.length) setAlerts((prev) => [...dataArray, ...prev].slice(0, 100));
        } catch {
          // Ignore malformed payloads
        }
      });
    } catch {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setConnectionStatus('disconnected');
    }
    return () => { if (pulse) pulse.close(); };
  }, []);

  const status = STATUS[connectionStatus];

  return (
    <Card className="flex flex-col">
      <CardHeader
        title="High-risk alerts"
        description="Sessions whose risk score crosses the alert threshold."
        actions={(
          <span className="inline-flex items-center gap-1.5 text-[13px] text-stone-600">
            <span className={cx('h-2 w-2 rounded-full', status.dot)} aria-hidden="true" />{status.label}
          </span>
        )}
      />
      {alerts.length === 0 ? (
        <EmptyState icon={BellOff} title="No alerts" description="Nothing needs your attention right now." className="py-10" />
      ) : (
        <ul className="max-h-[560px] divide-y divide-stone-100 overflow-y-auto">
          {alerts.map((alert, idx) => (
            <li key={`${alert.session_id}-${idx}`} className="flex gap-3 px-5 py-3.5">
              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-600" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate text-sm font-medium text-stone-900">{alert.student}</p>
                  <p className="shrink-0 text-sm font-semibold text-red-800 tabular">{(alert.risk * 100).toFixed(0)}%</p>
                </div>
                <p className="text-[13px] capitalize text-stone-600">{(alert.primary_violation || 'Unusual behaviour').replace(/_/g, ' ')}</p>
                {alert.metrics && (
                  <div className="mt-2 grid grid-cols-3 gap-3">
                    <Signal label="Identity match" value={alert.metrics.sim} bad={alert.metrics.sim < 0.5} />
                    <Signal label="Face present" value={alert.metrics.presence} bad={alert.metrics.presence < 0.4} />
                    <Signal label="Speech" value={alert.metrics.audio} bad={alert.metrics.audio > 0.6} />
                  </div>
                )}
                <Button variant="ghost" size="sm" className="-ml-2 mt-1.5 text-accent-700" onClick={() => onDeepDive(alert.session_id)}>
                  Review session
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
