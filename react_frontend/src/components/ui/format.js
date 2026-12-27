// Shared formatting helpers. Dates use the viewer's locale and time zone.

export const cx = (...classes) => classes.filter(Boolean).join(' ');

const dateTime = new Intl.DateTimeFormat(undefined, {
  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
});
const dateTimeYear = new Intl.DateTimeFormat(undefined, {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
});
const timeOnly = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });

const sameDay = (a, b) => a.toDateString() === b.toDateString();

export function formatDateTime(value) {
  if (!value) return '';
  const d = new Date(value);
  return (d.getFullYear() === new Date().getFullYear() ? dateTime : dateTimeYear).format(d);
}

// "9 Jan, 10:00 – 12:00" or "9 Jan, 10:00 – 11 Jan, 18:00"
export function formatWindow(start, end) {
  if (!start || !end) return '';
  const s = new Date(start);
  const e = new Date(end);
  return `${formatDateTime(s)} – ${sameDay(s, e) ? timeOnly.format(e) : formatDateTime(e)}`;
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

// "in 3 hours", "in 2 days", "5 minutes ago"
export function formatRelative(value) {
  if (!value) return '';
  const diff = (new Date(value).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 60) return relative.format(Math.round(diff), 'second');
  if (abs < 3600) return relative.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return relative.format(Math.round(diff / 3600), 'hour');
  return relative.format(Math.round(diff / 86400), 'day');
}

export function formatDuration(minutes) {
  if (!minutes) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

// Value for <input type="datetime-local"> from an ISO string, in local time.
export function toLocalInput(value) {
  if (!value) return '';
  const d = new Date(value);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const EXAM_TYPE_LABELS = {
  coding: 'Coding',
  mcq: 'Multiple choice',
  descriptive: 'Written answer',
  hybrid: 'Mixed',
};
