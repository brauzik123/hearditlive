import { NextResponse } from 'next/server';
import { createClient } from '../../../utils/supabase/server';
import { createAdminClient } from '../../../utils/supabase/admin';
import { rateLimit } from '../../../utils/rateLimit';

const KEEP_DAYS = 30;

// Errors that happen in the browser (e.g. saving a show talks to the
// database directly, a page crash) are otherwise invisible. They're kept in
// client_errors (the hosting logs only last an hour) and logged here too.
export async function POST(request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const admin = createAdminClient();
  if (user) {
    const limited = await rateLimit(admin, 'clientError', user.id);
    if (limited) return limited;
  }

  const body = await request.json().catch(() => ({}));
  const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : null);
  const row = {
    user_id: user?.id ?? null,
    where_: text(body.where, 120),
    message: text(body.message, 500),
    code: text(body.code, 40),
    details: text(body.details, 500),
    user_agent: text(request.headers.get('user-agent'), 200),
  };
  console.error('client error:', JSON.stringify(row));

  const { error } = await admin.from('client_errors').insert(row);
  if (error) console.warn('client error not stored:', error.message);
  // Now and then, forget errors older than a month.
  if (Math.random() < 0.05) {
    await admin
      .from('client_errors')
      .delete()
      .lt('created_at', new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString());
  }
  return NextResponse.json({ ok: true });
}
