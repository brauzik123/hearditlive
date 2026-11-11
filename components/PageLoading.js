'use client';

import { Loader2 } from 'lucide-react';
import { useI18n } from '../i18n/client';

// Shown the moment you tap a link, while the next page is put together on
// the server (see loading.js files).
export default function PageLoading() {
  const { t } = useI18n();
  return (
    <main className="flex justify-center p-12" role="status">
      <Loader2 size={20} className="animate-spin text-muted" aria-label={t('common.loading')} />
    </main>
  );
}
