import React from 'react';
import { Check } from 'lucide-react';
import { Brand, Card } from '../ui';
import { cx } from '../ui/format';

const EXAM_STEPS = ['Consent', 'Connection', 'Camera and microphone', 'Rules', 'Identity'];

// The frame shared by every step before an exam starts: brand, a step list, then one card.
export default function StepFrame({ step, title, description, children, wide = false }) {
  return (
    <div className="min-h-screen bg-stone-50 px-4 py-10 sm:py-14">
      <div className={cx('mx-auto', wide ? 'max-w-3xl' : 'max-w-xl')}>
        <Brand className="mb-8 justify-center" />
        <ol className="mb-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[13px]" aria-label="Steps before the exam">
          {EXAM_STEPS.map((label, i) => {
            const done = i < step;
            const current = i === step;
            return (
              <li key={label} className={cx('flex items-center gap-1.5',
                current ? 'font-medium text-stone-900' : done ? 'text-stone-600' : 'text-stone-400')}
                aria-current={current ? 'step' : undefined}>
                <span className={cx('flex h-5 w-5 items-center justify-center rounded-full border text-[11px] tabular',
                  done ? 'border-green-700 bg-green-700 text-white'
                    : current ? 'border-accent-700 text-accent-700' : 'border-stone-300')}>
                  {done ? <Check size={11} aria-hidden="true" /> : i + 1}
                </span>
                {label}
              </li>
            );
          })}
        </ol>
        <Card className="px-6 py-7 sm:px-8">
          <h1 className="font-serif text-2xl font-semibold text-stone-900">{title}</h1>
          {description && <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{description}</p>}
          <div className="mt-6">{children}</div>
        </Card>
      </div>
    </div>
  );
}
