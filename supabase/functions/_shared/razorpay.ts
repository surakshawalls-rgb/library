import { createClient, SupabaseClient } from '@supabase/supabase-js';

export const MANAGEMENT_ROLES = new Set(['su', 'admin', 'library_manager', 'editor']);

export function getCorsHeaders(req: Request): Record<string, string> {
  const allowedRaw = Deno.env.get('RAZORPAY_ALLOWED_ORIGINS') ?? '*';
  const origin = req.headers.get('Origin') ?? '';
  let allowOrigin = '*';
  if (allowedRaw !== '*') {
    const allowed = allowedRaw.split(',').map((s) => s.trim()).filter(Boolean);
    allowOrigin = allowed.includes(origin) ? origin : allowed[0] ?? '';
  }
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-razorpay-signature, x-razorpay-event-id',
    'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
    'Vary': 'Origin',
  };
}

export function jsonResponse(
  req: Request,
  status: number,
  body: Record<string, unknown>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...getCorsHeaders(req), 'Content-Type': 'application/json' },
  });
}

export function getServiceClient(): SupabaseClient {
  const url = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !serviceKey) {
    throw new Error('Supabase server configuration is missing.');
  }
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

export function getRazorpayConfig(): { keyId: string; keySecret: string } {
  const keyId = Deno.env.get('RAZORPAY_KEY_ID')?.trim() ?? '';
  const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')?.trim() ?? '';
  if (!keyId || !keySecret || keySecret.includes('YOUR_')) {
    throw new Error('RAZORPAY_CONFIG_MISSING');
  }
  return { keyId, keySecret };
}

export function getWebhookSecret(): string {
  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')?.trim() ?? '';
  if (!secret || secret.includes('YOUR_')) {
    throw new Error('RAZORPAY_WEBHOOK_SECRET_MISSING');
  }
  return secret;
}

export function basicAuthHeader(keyId: string, keySecret: string): string {
  return 'Basic ' + btoa(`${keyId}:${keySecret}`);
}

export function rupeesToPaise(rupees: number | string | null | undefined): number {
  const n = Number(rupees ?? 0);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * 100);
}

export function isValidAmountPaise(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 100;
}

export async function hmacSha256Hex(payload: string, secret: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (left.length !== right.length || left.length === 0) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifyCaller(
  req: Request,
  admin: SupabaseClient,
): Promise<{ userId: string; isStaff: boolean; email: string } | null> {
  const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  const claims = (data.user.app_metadata ?? {}) as Record<string, unknown>;
  if (claims['library_suspended'] === true) return null;
  const role = String(claims['library_role'] ?? '');
  return {
    userId: data.user.id,
    isStaff: MANAGEMENT_ROLES.has(role),
    email: data.user.email ?? '',
  };
}

export async function canAccessStudent(
  admin: SupabaseClient,
  caller: { userId: string; isStaff: boolean },
  studentId: string,
): Promise<boolean> {
  if (caller.isStaff) return true;
  const { data, error } = await admin.rpc('library_verify_student_account', {
    p_account_id: caller.userId,
    p_student_id: studentId,
  });
  return !error && data === true;
}

export async function razorpayRequest<T>(
  path: string,
  init: RequestInit,
  keyId: string,
  keySecret: string,
): Promise<{ ok: boolean; status: number; data: T }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`https://api.razorpay.com/v1${path}`, {
      ...init,
      headers: {
        Authorization: basicAuthHeader(keyId, keySecret),
        'Content-Type': 'application/json',
        ...(init.headers ?? {}),
      },
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as T;
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}
