import React, { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import api from '../../services/api';
import { Badge, Card, CardHeader, EmptyState, Spinner } from '../ui';
import { formatDateTime } from '../ui/format';

// Media is served under /media (proxied by Vite in dev, same-origin in prod).
const BASE_URL = import.meta.env.VITE_API_URL ? import.meta.env.VITE_API_URL.replace(/\/api\/?$/, '') : '';
const mediaUrl = (url) => (url.startsWith('http') ? url : `${BASE_URL}${url}`);

export default function ViolationGallery({ onDeepDive }) {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const res = await api.get('/proctoring_records/');
        setRecords(res.data);
      } catch {
        setRecords([]);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <Card>
      <CardHeader title="Flagged moments" description={`The latest ${records.length} frames the system flagged, newest first.`} />
      {loading ? (
        <div className="py-12"><Spinner className="mx-auto" /></div>
      ) : records.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="Nothing flagged" description="Flagged frames from exams will appear here." className="py-10" />
      ) : (
        <ul className="grid gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3">
          {records.map((record) => (
            <li key={record.id}>
              <button type="button" onClick={() => onDeepDive?.(record.session_id)}
                className="group block w-full overflow-hidden rounded-md border border-stone-200 text-left hover:border-stone-400">
                <div className="aspect-video bg-stone-100">
                  {record.snapshot_url && (
                    <img src={mediaUrl(record.snapshot_url)} alt={`Flagged frame of ${record.student_name}`} loading="lazy"
                      className="h-full w-full object-cover" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                  )}
                </div>
                <div className="px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-medium text-stone-900">{record.student_name}</p>
                    <Badge tone={record.risk_score >= 0.7 ? 'danger' : 'warning'}>{(record.risk_score * 100).toFixed(0)}%</Badge>
                  </div>
                  <p className="mt-0.5 truncate text-[13px] capitalize text-stone-600">
                    {record.violation_type?.replace(/_/g, ' ') || 'Unknown'}
                  </p>
                  <p className="mt-0.5 text-xs text-stone-500">{formatDateTime(record.created_at)}</p>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
