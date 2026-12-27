import React, { useEffect, useId, useRef } from 'react';
import { X, Loader2, ShieldCheck } from 'lucide-react';
import { cx } from './format';

/* ------------------------------------------------------------------ Buttons */

const BUTTON_VARIANTS = {
  primary: 'bg-accent-700 text-white hover:bg-accent-800 border border-accent-700 hover:border-accent-800',
  secondary: 'bg-white text-stone-800 border border-stone-300 hover:bg-stone-50 hover:border-stone-400',
  ghost: 'bg-transparent text-stone-700 border border-transparent hover:bg-stone-100',
  danger: 'bg-white text-red-700 border border-red-200 hover:bg-red-50 hover:border-red-300',
  dangerSolid: 'bg-red-700 text-white border border-red-700 hover:bg-red-800',
};
const BUTTON_SIZES = {
  sm: 'h-8 px-3 text-[13px] gap-1.5',
  md: 'h-9 px-3.5 text-sm gap-2',
  lg: 'h-11 px-5 text-[15px] gap-2',
};

export function Button({
  variant = 'primary', size = 'md', icon: Icon, iconRight: IconRight, loading = false,
  className, children, disabled, type = 'button', ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cx(
        'inline-flex items-center justify-center rounded-md font-medium whitespace-nowrap',
        'transition-colors disabled:opacity-50 disabled:cursor-not-allowed',
        BUTTON_VARIANTS[variant], BUTTON_SIZES[size], className,
      )}
      {...props}
    >
      {loading ? <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        : Icon && <Icon size={size === 'sm' ? 14 : 16} aria-hidden="true" />}
      {children}
      {IconRight && !loading && <IconRight size={size === 'sm' ? 14 : 16} aria-hidden="true" />}
    </button>
  );
}

export function IconButton({ icon, label, className, size = 16, ...props }) {
  const Icon = icon;
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-500',
        'hover:bg-stone-100 hover:text-stone-800 transition-colors disabled:opacity-40',
        className,
      )}
      {...props}
    >
      <Icon size={size} aria-hidden="true" />
    </button>
  );
}

/* -------------------------------------------------------------- Surfaces */

export function Card({ className, children, as = 'div', ...props }) {
  const Tag = as;
  return (
    <Tag className={cx('rounded-lg border border-stone-200 bg-white', className)} {...props}>
      {children}
    </Tag>
  );
}

export function CardHeader({ title, description, actions, className }) {
  return (
    <div className={cx('flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-4', className)}>
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold text-stone-900">{title}</h2>
        {description && <p className="mt-0.5 text-[13px] text-stone-500">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PageHeader({ title, description, actions, eyebrow }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && <p className="mb-1 text-[13px] font-medium text-stone-500">{eyebrow}</p>}
        <h1 className="font-serif text-[26px] font-semibold leading-tight text-stone-900">{title}</h1>
        {description && <p className="mt-1 max-w-2xl text-sm text-stone-600">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, className }) {
  return (
    <div className={cx('rounded-lg border border-stone-200 bg-white px-4 py-3.5', className)}>
      <p className="text-[13px] text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-stone-900 tabular">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-stone-500">{hint}</p>}
    </div>
  );
}

const BADGE_TONES = {
  neutral: 'bg-stone-100 text-stone-700 border-stone-200',
  accent: 'bg-accent-50 text-accent-700 border-accent-100',
  success: 'bg-green-50 text-green-800 border-green-200',
  warning: 'bg-amber-50 text-amber-800 border-amber-200',
  danger: 'bg-red-50 text-red-800 border-red-200',
};

export function Badge({ tone = 'neutral', icon: Icon, className, children }) {
  return (
    <span className={cx(
      'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
      BADGE_TONES[tone], className,
    )}>
      {Icon && <Icon size={12} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, description, action, className }) {
  return (
    <div className={cx('flex flex-col items-center px-6 py-12 text-center', className)}>
      {Icon && (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-stone-100 text-stone-500">
          <Icon size={20} aria-hidden="true" />
        </div>
      )}
      <p className="text-sm font-medium text-stone-900">{title}</p>
      {description && <p className="mt-1 max-w-sm text-[13px] text-stone-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Spinner({ size = 20, className, label = 'Loading' }) {
  return <Loader2 size={size} className={cx('animate-spin text-stone-400', className)} role="status" aria-label={label} />;
}

export function PageLoader({ label = 'Loading…' }) {
  return (
    <div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-stone-500">
      <Spinner size={18} /> {label}
    </div>
  );
}

export function Alert({ tone = 'danger', icon: Icon, title, children, className, action }) {
  const tones = {
    danger: 'border-red-200 bg-red-50 text-red-900',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    info: 'border-accent-100 bg-accent-50 text-accent-800',
    success: 'border-green-200 bg-green-50 text-green-900',
  };
  return (
    <div role={tone === 'danger' ? 'alert' : 'status'}
      className={cx('flex items-start gap-3 rounded-md border px-3.5 py-3 text-[13px]', tones[tone], className)}>
      {Icon && <Icon size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
      <div className="min-w-0 flex-1">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={title ? 'mt-0.5 opacity-90' : ''}>{children}</div>}
      </div>
      {action}
    </div>
  );
}

/* ------------------------------------------------------------------ Forms */

const CONTROL = cx(
  'block w-full rounded-md border border-stone-300 bg-white px-3 text-sm text-stone-900',
  'placeholder:text-stone-400 transition-colors',
  'hover:border-stone-400 focus:border-accent-600 focus:outline-none focus:ring-2 focus:ring-accent-600/20',
  'disabled:bg-stone-50 disabled:text-stone-500',
);

export function Field({ label, hint, error, htmlFor, required, children, className }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-stone-800">
          {label}{required && <span className="text-red-700" aria-hidden="true"> *</span>}
        </label>
      )}
      {children}
      {error ? <p className="mt-1 text-xs text-red-700">{error}</p>
        : hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
    </div>
  );
}

export function Input({ className, ...props }) {
  return <input className={cx(CONTROL, 'h-9', className)} {...props} />;
}

export function Textarea({ className, rows = 4, ...props }) {
  return <textarea rows={rows} className={cx(CONTROL, 'py-2 leading-relaxed', className)} {...props} />;
}

export function Select({ className, children, ...props }) {
  return <select className={cx(CONTROL, 'h-9 pr-8', className)} {...props}>{children}</select>;
}

export function Checkbox({ label, description, className, id, ...props }) {
  const auto = useId();
  const cid = id || auto;
  return (
    <label htmlFor={cid} className={cx('flex cursor-pointer items-start gap-2.5', className)}>
      <input id={cid} type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-stone-300 accent-accent-700" {...props} />
      <span className="min-w-0">
        <span className="block text-sm text-stone-800">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-stone-500">{description}</span>}
      </span>
    </label>
  );
}

// A row of mutually exclusive choices (tabs or a toggle).
export function Segmented({ options, value, onChange, className, ariaLabel }) {
  return (
    <div role="radiogroup" aria-label={ariaLabel}
      className={cx('inline-flex rounded-md border border-stone-300 bg-stone-100 p-0.5', className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-[5px] px-3 py-1.5 text-[13px] font-medium transition-colors',
            value === o.value ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-600 hover:text-stone-900',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ Modal */

export function Modal({ open, onClose, title, description, children, footer, size = 'md', dismissable = true }) {
  const panelRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    panelRef.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape' && dismissable) onClose?.(); };
    window.addEventListener('keydown', onKey);
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, onClose, dismissable]);

  if (!open) return null;
  const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };

  return (
    <div
      className="fixed inset-0 z-[100] overflow-y-auto bg-stone-900/40 animate-fade-in"
      onMouseDown={(e) => { if (dismissable && e.target === e.currentTarget) onClose?.(); }}
    >
      <div className="flex min-h-full items-start justify-center p-4 sm:items-center sm:p-6"
        onMouseDown={(e) => { if (dismissable && e.target === e.currentTarget) onClose?.(); }}>
        <div
          ref={panelRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          className={cx('w-full rounded-lg border border-stone-200 bg-white shadow-xl outline-none', widths[size])}
        >
          <div className="flex items-start justify-between gap-4 border-b border-stone-200 px-5 py-4">
            <div className="min-w-0">
              <h2 id={titleId} className="text-base font-semibold text-stone-900">{title}</h2>
              {description && <p className="mt-0.5 text-[13px] text-stone-500">{description}</p>}
            </div>
            {dismissable && <IconButton icon={X} label="Close" onClick={onClose} className="-mr-1.5 -mt-1" />}
          </div>
          <div className="px-5 py-5">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-stone-200 bg-stone-50 px-5 py-3 rounded-b-lg">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ Brand */

export function Brand({ subtitle, className, inverted = false }) {
  return (
    <div className={cx('flex items-center gap-2.5', className)}>
      <div className={cx('flex h-8 w-8 items-center justify-center rounded-md',
        inverted ? 'bg-white text-accent-700' : 'bg-accent-700 text-white')}>
        <ShieldCheck size={18} aria-hidden="true" />
      </div>
      <div className="leading-tight">
        <p className={cx('font-serif text-[17px] font-semibold', inverted ? 'text-white' : 'text-stone-900')}>DevProctor</p>
        {subtitle && <p className={cx('text-xs', inverted ? 'text-white/70' : 'text-stone-500')}>{subtitle}</p>}
      </div>
    </div>
  );
}
