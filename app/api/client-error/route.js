import { NextResponse } from 'next/server';
import { createClient } from '../../../utils/supabase/server';
import { createAdminClient } from '../../../utils/supabase/admin';
import { rateLimit } from '../../../utils/rateLimit';

// Errors that happen in the browser (e.g. saving a show talks to the
// database directly) are otherwise invisible: they're written to the server
// log here, where they show up in Vercel's logs.
export async function POST(request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const limited = await rateLimit(createAdminClient(), 'clientError', user.id);
    if (limited) return limited;
  }

  const body = await request.json().catch(() => ({}));
  const text = (value, max) => (typeof value === 'string' ? value.slice(0, max) : null);
  console.error('client error:', JSON.stringify({
    where: text(body.where, 120),
    message: text(body.message, 500),
    code: text(body.code, 40),
    details: text(body.details, 500),
    user: user?.id ?? 'not signed in',
  }));
  return NextResponse.json({ ok: true });
}
