import React from 'react';
import { Brand } from '../ui';

// Shared frame for sign-in and registration: a quiet column with the brand above the card.
export default function AuthLayout({ title, description, children, footer, wide = false }) {
  return (
    <div className="min-h-screen bg-stone-50 px-4 py-12 sm:py-16">
      <div className={wide ? 'mx-auto w-full max-w-lg' : 'mx-auto w-full max-w-sm'}>
        <Brand className="mb-8 justify-center" />
        <div className="rounded-lg border border-stone-200 bg-white px-6 py-7 sm:px-8">
          <h1 className="font-serif text-2xl font-semibold text-stone-900">{title}</h1>
          {description && <p className="mt-1 text-sm text-stone-600">{description}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <p className="mt-6 text-center text-sm text-stone-600">{footer}</p>}
      </div>
    </div>
  );
}
