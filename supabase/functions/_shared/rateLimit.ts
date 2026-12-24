// Per-user sliding-window rate limiting, enforced in Postgres via the
// check_and_record_rate_limit() function (see the matching migration).
// Keeps a single authenticated user from scripting unlimited calls to the
// AI endpoints at full Anthropic cost.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

/** Returns true if the call is allowed (and has been recorded), false if
 *  the caller is over the limit. Fails open on an unexpected error from
 *  the rate-limit check itself -- a transient DB hiccup here shouldn't
 *  block a legitimate user, since this is a cost-control measure layered
 *  on top of the real auth check, not the primary security boundary. */
export async function checkRateLimit(
  userId: string,
  endpoint: string,
  limit: number,
  windowMinutes: number,
): Promise<boolean> {
  try {
    const resp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/check_and_record_rate_limit`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${SERVICE_ROLE}`,
        apikey: SERVICE_ROLE,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_user_id: userId,
        p_endpoint: endpoint,
        p_limit: limit,
        p_window_minutes: windowMinutes,
      }),
    });
    if (!resp.ok) {
      // eslint-disable-next-line no-console
      console.warn('[rateLimit] check failed, allowing request:', await resp.text());
      return true;
    }
    return (await resp.json()) === true;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[rateLimit] check errored, allowing request:', err);
    return true;
  }
}
