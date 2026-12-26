import { createClient } from '@supabase/supabase-js';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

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
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(`${header}.${claim}`)
  );
  const assertion = `${header}.${claim}.${base64Url(sig)}`;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!res.ok) throw new Error('Failed to get FCM token');
  return (await res.json()).access_token;
}

function istNowParts() {
  const ist = new Date(Date.now() + 19800000);
  const yyyy = ist.getUTCFullYear();
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const hour = ist.getUTCHours();
  const minute = ist.getUTCMinutes();
  return {
    today: `${yyyy}-${mm}-${dd}`,
    monthDay: `${mm}-${dd}`,
    hour,
    minute,
    slot: hour < 12 ? 'Morning' : 'Evening',
  };
}

function firstName(full?: string | null): string {
  return (full || 'Student').trim().split(' ')[0] || 'Student';
}

function formatDateDisplay(iso: string): string {
  return new Date(iso.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

async function sendFcm(
  adminClient: any,
  saRaw: string | undefined,
  userIds: string[],
  title: string,
  body: string,
  route: string
): Promise<number> {
  if (!saRaw || !userIds.length) return 0;
  const { data: tokens } = await adminClient
    .from('user_push_tokens')
    .select('fcm_token')
    .in('user_id', userIds)
    .eq('is_active', true);

  const unique = Array.from(new Set((tokens || []).map((t: { fcm_token: string }) => t.fcm_token)));
  if (!unique.length) return 0;

  let sa: { project_id: string; client_email: string; private_key: string };
  try {
    sa = JSON.parse(saRaw);
  } catch {
    return 0;
  }

  const accessToken = await getGoogleAccessToken(sa);
  const fcmUrl = `https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`;
  const stale: string[] = [];
  let sent = 0;

  for (const token of unique) {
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
            notification: { title, body },
            data: { route },
            android: {
              priority: 'HIGH',
              notification: { channel_id: 'suraksha_high_priority' },
            },
          },
        }),
      });
      if (resp.ok) sent++;
      else {
        const errText = await resp.text();
        if (errText.includes('UNREGISTERED') || errText.includes('registration-token-not-registered')) {
          stale.push(token);
        }
      }
    } catch {
      // continue to remaining tokens
    }
  }

  if (stale.length) {
    await adminClient.from('user_push_tokens').update({ is_active: false }).in('fcm_token', stale);
  }
  return sent;
}

async function createAndPush(
  adminClient: any,
  saRaw: string | undefined,
  studentToAccount: Map<string, string>,
  studentId: string,
  title: string,
  message: string,
  category: string,
  sinceIso: string,
  route: string
): Promise<{ created: number; pushed: number }> {
  const { data: existing } = await adminClient
    .from('library_notices')
    .select('id')
    .eq('target_student_id', studentId)
    .eq('title', title)
    .gte('created_at', sinceIso)
    .limit(1);

  if (existing && existing.length) return { created: 0, pushed: 0 };

  await adminClient.from('library_notices').insert({
    audience: 'student',
    target_student_id: studentId,
    title,
    message,
    category,
    created_by: null,
  });

  const acc = studentToAccount.get(studentId);
  const pushed = acc ? await sendFcm(adminClient, saRaw, [acc], title, message, route) : 0;
  return { created: 1, pushed };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json({ success: false, message: 'Method not allowed' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const cronSecret = Deno.env.get('CRON_SECRET');
  const saRaw = Deno.env.get('FIREBASE_SERVICE_ACCOUNT');
  if (!supabaseUrl || !serviceKey) return json({ success: false, message: 'Missing server config' }, 500);

  const providedSecret = req.headers.get('x-cron-secret');
  const authHeader = req.headers.get('Authorization') || '';
  const isAuthorized =
    (cronSecret && providedSecret === cronSecret) || authHeader === `Bearer ${serviceKey}`;
  if (!isAuthorized) {
    return json({ success: false, message: 'Unauthorized' }, 401);
  }

  const url = new URL(req.url);
  const type = (url.searchParams.get('type') || 'expiry').toLowerCase();
  const followUp = url.searchParams.get('followup') === '1';
  const adminClient = createClient(supabaseUrl, serviceKey);
  const { today, monthDay, slot } = istNowParts();
  const dayStartIso = `${today}T00:00:00+05:30`;

  // Map student_id -> auth account UUID
  const { data: memberRows } = await adminClient
    .schema('sl_private')
    .from('members')
    .select('student, account');
  const studentToAccount = new Map<string, string>();
  for (const r of memberRows || []) studentToAccount.set(r.student, r.account);

  let noticesCreated = 0;
  let pushesSent = 0;

  // ---------------- 1. BIRTHDAY (6:00 AM IST) ----------------
  if (type === 'birthday') {
    const { data: students } = await adminClient
      .from('library_students')
      .select('id, name, date_of_birth')
      .not('date_of_birth', 'is', null);

    for (const s of students || []) {
      if (String(s.date_of_birth || '').slice(5, 10) !== monthDay) continue;
      const name = firstName(s.name);
      const r = await createAndPush(
        adminClient,
        saRaw,
        studentToAccount,
        s.id,
        `Happy Birthday, ${name}!`,
        `Wishing you a very Happy Birthday, ${name}, and a bright, successful year ahead! Keep chasing your goals — With warm wishes, Team Suraksha Library.`,
        'personal',
        dayStartIso,
        '/student/notifications'
      );
      noticesCreated += r.created;
      pushesSent += r.pushed;
    }
    return json({ success: true, type: 'birthday', date: today, noticesCreated, pushesSent });
  }

  // ---------------- 2. CHECK-IN REMINDER (8:00 AM IST + follow-up) ----------------
  if (type === 'checkin') {
    const { data: activeStudents } = await adminClient
      .from('library_students')
      .select('id, name')
      .eq('status', 'active');

    const { data: todayRows } = await adminClient
      .from('library_attendance')
      .select('student_id')
      .eq('date', today);
    const checkedInSet = new Set((todayRows || []).map((r: { student_id: string }) => r.student_id));

    const title = followUp ? "Reminder: Don't Forget to Check In" : 'Good Morning! Time to Check In';

    for (const s of activeStudents || []) {
      if (checkedInSet.has(s.id)) continue;
      const name = firstName(s.name);
      const message = followUp
        ? `Hi ${name}, you haven't checked in today yet. Open Suraksha Library to mark your attendance before the window closes.`
        : `Hi ${name}, it's 8:00 AM — time to mark your attendance and start a productive study day at Suraksha Library!`;
      const r = await createAndPush(
        adminClient,
        saRaw,
        studentToAccount,
        s.id,
        title,
        message,
        'announcement',
        dayStartIso,
        '/student/home'
      );
      noticesCreated += r.created;
      pushesSent += r.pushed;
    }
    return json({ success: true, type: 'checkin', followUp, date: today, noticesCreated, pushesSent });
  }

  // ---------------- 3. CHECK-OUT REMINDER (6:00 PM IST + follow-up) ----------------
  if (type === 'checkout') {
    const { data: openRows } = await adminClient
      .from('library_attendance')
      .select('student_id')
      .eq('date', today)
      .is('check_out_time', null);

    const openIds = Array.from(new Set((openRows || []).map((r: { student_id: string }) => r.student_id)));
    if (!openIds.length) {
      return json({ success: true, type: 'checkout', followUp, date: today, noticesCreated: 0, pushesSent: 0 });
    }

    const { data: studentRows } = await adminClient
      .from('library_students')
      .select('id, name')
      .in('id', openIds);

    const title = followUp ? 'Reminder: Mark Your Check-Out' : 'Time to Check Out';

    for (const s of studentRows || []) {
      const name = firstName(s.name);
      const message = followUp
        ? `Hi ${name}, your study session is still open. Please tap Check Out so your study hours are recorded accurately in your monthly report.`
        : `Hi ${name}, it's 6:00 PM — remember to mark your check-out before leaving Suraksha Library today.`;
      const r = await createAndPush(
        adminClient,
        saRaw,
        studentToAccount,
        s.id,
        title,
        message,
        'announcement',
        dayStartIso,
        '/student/home'
      );
      noticesCreated += r.created;
      pushesSent += r.pushed;
    }
    return json({ success: true, type: 'checkout', followUp, date: today, noticesCreated, pushesSent });
  }

  // ---------------- 4. EXPIRY REMINDER (7:00 AM & 7:00 PM IST) ----------------
  const { data: seats } = await adminClient
    .from('library_seats')
    .select('seat_no, full_time_student_id, full_time_expiry, first_half_student_id, first_half_expiry, second_half_student_id, second_half_expiry');

  const latestByStudent = new Map<string, { seatNo: number; expiry: string }>();
  const consider = (studentId: string | null, expiry: string | null, seatNo: number) => {
    if (!studentId || !expiry) return;
    const prev = latestByStudent.get(studentId);
    if (!prev || expiry > prev.expiry) latestByStudent.set(studentId, { seatNo, expiry });
  };
  for (const row of seats || []) {
    consider(row.full_time_student_id, row.full_time_expiry, row.seat_no);
    consider(row.first_half_student_id, row.first_half_expiry, row.seat_no);
    consider(row.second_half_student_id, row.second_half_expiry, row.seat_no);
  }

  const todayMs = new Date(today + 'T00:00:00Z').getTime();
  const targetIds = Array.from(latestByStudent.entries())
    .filter(([, v]) => {
      const diff = Math.round((new Date(v.expiry.slice(0, 10) + 'T00:00:00Z').getTime() - todayMs) / 86400000);
      return diff <= 5;
    })
    .map(([id]) => id);

  if (!targetIds.length) {
    return json({ success: true, type: 'expiry', date: today, slot, noticesCreated: 0, pushesSent: 0 });
  }

  const { data: studentRows } = await adminClient
    .from('library_students')
    .select('id, name')
    .in('id', targetIds);
  const nameMap = new Map<string, string>();
  for (const s of studentRows || []) nameMap.set(s.id, firstName(s.name));

  const slotStartIso = slot === 'Morning' ? dayStartIso : `${today}T12:00:00+05:30`;

  for (const studentId of targetIds) {
    const info = latestByStudent.get(studentId)!;
    const diff = Math.round((new Date(info.expiry.slice(0, 10) + 'T00:00:00Z').getTime() - todayMs) / 86400000);
    const name = nameMap.get(studentId) || 'Student';
    const expText = formatDateDisplay(info.expiry);
    const isExpired = diff < 0;

    const r = await createAndPush(
      adminClient,
      saRaw,
      studentToAccount,
      studentId,
      isExpired
        ? `${slot} Reminder: Membership Expired`
        : diff === 0
          ? `${slot} Reminder: Membership Expires Today`
          : `${slot} Reminder: ${diff} Day(s) Left`,
      isExpired
        ? `Hi ${name}, your library membership (Seat #${info.seatNo}) expired on ${expText}. Please renew your plan to continue using your seat.`
        : diff === 0
          ? `Hi ${name}, your library membership (Seat #${info.seatNo}) expires today (${expText}). Please renew now to continue without interruption.`
          : `Hi ${name}, your library membership (Seat #${info.seatNo}) expires on ${expText} (${diff} day(s) remaining). Please renew early to continue without interruption.`,
      isExpired ? 'fee_reminder' : 'renewal',
      slotStartIso,
      '/student/fees'
    );
    noticesCreated += r.created;
    pushesSent += r.pushed;
  }

  return json({ success: true, type: 'expiry', date: today, slot, noticesCreated, pushesSent });
});
