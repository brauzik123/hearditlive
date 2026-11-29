import { createClient } from '../../../utils/supabase/server';
import { checked } from '../../../utils/checked';
import { posterYears } from '../../../utils/poster';
import PosterView from './_components/PosterView';

// Your year as a festival poster, to save or share.
export default async function PosterPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: dates } = checked(
    await supabase.from('concert_entries').select('event_date').eq('user_id', user.id).eq('entry_type', 'attended').limit(5000)
  );
  return <PosterView years={posterYears(dates ?? [])} />;
}
