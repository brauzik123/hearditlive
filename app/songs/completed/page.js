import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { createClient } from '../../../utils/supabase/server';
import { getI18n } from '../../../i18n/server';
import { getCompletedSongs } from '../../../utils/completedData';
import CompletedView from './_components/CompletedView';

// Collaborations you've heard live from every artist on them, and the ones
// still in progress. Worked out here; sorted and filtered in the browser.
export default async function CompletedSongsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const [{ t }, songs] = await Promise.all([getI18n(), getCompletedSongs(supabase, user.id)]);

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-6 md:py-10">
      <Link href="/songs" className="flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft size={16} /> {t('nav.songs')}
      </Link>
      <div>
        <h1 className="marquee text-5xl">{t('completed.title')}</h1>
        <p className="mt-1 max-w-prose text-sm text-muted">{t('completed.subtitle')}</p>
      </div>
      <CompletedView songs={songs} />
    </main>
  );
}
