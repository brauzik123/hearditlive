// Sends a browser-side error to the server log (see /api/client-error).
// Best effort: a failed report never adds a second error.
export function reportError(where, err) {
  try {
    fetch('/api/client-error', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        where,
        message: String(err?.message ?? err),
        // Supabase errors carry a Postgres code and details.
        code: err?.code ?? null,
        details: err?.details ?? err?.hint ?? null,
      }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Nothing to do.
  }
}
