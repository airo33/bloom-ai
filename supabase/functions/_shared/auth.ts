// Verifies the caller holds a real user session JWT, not just the public
// anon key (verify_jwt=true alone doesn't distinguish the two — the anon
// key is itself a validly-signed project token with no real user behind
// it). Returns the user id on success, or a Response to return as-is.

import { json } from './cors.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

export async function requireUser(req: Request): Promise<{ userId: string } | Response> {
  const auth = req.headers.get('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  if (!token) return json({ error: 'missing auth' }, 401);

  const userResp = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: SERVICE_ROLE },
  });
  if (!userResp.ok) return json({ error: 'invalid token' }, 401);

  const userData = (await userResp.json()) as { id?: string };
  if (!userData.id) return json({ error: 'invalid token' }, 401);

  return { userId: userData.id };
}
