import { createClient } from '@supabase/supabase-js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const STAFF_ROLES = new Set(['su', 'admin', 'library_manager', 'editor']);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function base64Url(input: ArrayBuffer | Uint8Array | string): string {
  const bytes =
    typeof input === 'string'
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function getGoogleAccessToken(sa: { client_email: string; private_key: string }): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const pem = sa.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g, '');
  const keyBytes = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    keyBytes.buffer,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(`${header}.${claim}`)
  );
  const assertion = `${header}.${claim}.${base64Url(signature)}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) {
    throw new Error('Failed to obtain FCM access token');
  }
  const data = await res.json();
  return data.access_token;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ success: false, message: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const saRaw = Deno.env.get('FIREBASE_SERVICE_ACCOUNT');

  if (!supabaseUrl || !serviceKey || !anonKey) {
    return json({ success: false, message: 'Server configuration missing' }, 500);
  }
  if (!saRaw) {
    return json({ success: false, code: 'FCM_NOT_CONFIGURED', message: 'Firebase service account secret not configured yet.' }, 503);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ success: false, message: 'Authentication required' }, 401);

  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userErr } = await callerClient.auth.getUser();
  if (userErr || !userData?.user) return json({ success: false, message: 'Invalid session' }, 401);

  const role = userData.user.app_metadata?.library_role;
  if (!STAFF_ROLES.has(role)) {
    return json({ success: false, message: 'Only library staff can trigger push broadcasts' }, 403);
  }

  let body: { title?: string; message?: string; target_student_ids?: string[] | null; route?: string };
  try {
    body = await req.json();
  } catch {
    return json({ success: false, message: 'Invalid JSON body' }, 400);
  }

  const title = (body.title || '').trim().slice(0, 140);
  const message = (body.message || '').trim().slice(0, 500);
  const route = body.route || '/student/notifications';
  if (!title || !message) {
    return json({ success: false, message: 'Title and message are required' }, 400);
  }

  const adminClient = createClient(supabaseUrl, serviceKey);

  // Resolve target auth user IDs.
  let userIds: string[] = [];
  if (Array.isArray(body.target_student_ids) && body.target_student_ids.length > 0) {
    const { data: members } = await adminClient
      .schema('sl_private')
      .from('members')
      .select('account')
      .in('student', body.target_student_ids);
    userIds = (members || []).map((m: { account: string }) => m.account).filter(Boolean);
  } else {
    const { data: allTokens } = await adminClient
      .from('user_push_tokens')
      .select('user_id')
      .eq('is_active', true);
    userIds = Array.from(new Set((allTokens || []).map((t: { user_id: string }) => t.user_id)));
  }

  if (!userIds.length) {
    return json({ success: true, sent: 0, skipped: 0 });
  }

  const { data: tokens } = await adminClient
    .from('user_push_tokens')
    .select('fcm_token')
    .in('user_id', userIds)
    .eq('is_active', true);

  const uniqueTokens = Array.from(new Set((tokens || []).map((t: { fcm_token: string }) => t.fcm_token)));
  if (!uniqueTokens.length) {
    return json({ success: true, sent: 0, skipped: 0 });
  }

  let sa: { project_id: string; client_email: string; private_key: string };
  try {
    sa = JSON.parse(saRaw);
  } catch {
    return json({ success: false, message: 'Invalid FIREBASE_SERVICE_ACCOUNT JSON' }, 500);
  }

  const accessToken = await getGoogleAccessToken(sa);
  const fcmUrl = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;

  let sent = 0;
  let failed = 0;
  const staleTokens: string[] = [];

  for (const token of uniqueTokens) {
    try {
      const resp = await fetch(fcmUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            notification: { title, body: message },
            data: { route },
            android: {
              priority: 'HIGH',
              notification: { channel_id: 'suraksha_high_priority' },
            },
          },
        }),
      });
      if (resp.ok) {
        sent++;
      } else {
        failed++;
        const errText = await resp.text();
        if (errText.includes('UNREGISTERED') || errText.includes('registration-token-not-registered')) {
          staleTokens.push(token);
        }
      }
    } catch {
      failed++;
    }
  }

  if (staleTokens.length > 0) {
    await adminClient
      .from('user_push_tokens')
      .update({ is_active: false })
      .in('fcm_token', staleTokens);
  }

  return json({ success: true, sent, failed, deactivated: staleTokens.length });
});
