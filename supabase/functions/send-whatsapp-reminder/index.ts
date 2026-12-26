// supabase/functions/send-whatsapp-reminder/index.ts
// Sends WhatsApp messages (template or text) to library students via Meta Cloud API
// and persists each request so delivery webhooks can update final status.

import "jsr:@supabase/functions-js/edge-runtime.d.ts"
import { createClient } from 'npm:@supabase/supabase-js@2'

const WHATSAPP_ACCESS_TOKEN = Deno.env.get('WHATSAPP_ACCESS_TOKEN')!
const WHATSAPP_PHONE_NUMBER_ID = Deno.env.get('WHATSAPP_PHONE_NUMBER_ID')!
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
const WA_API_URL = `https://graph.facebook.com/v19.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

type TrackingStatus = 'queued' | 'accepted' | 'sent' | 'delivered' | 'read' | 'failed'

interface StudentTarget {
  student_id?: string
  phone: string
  name: string
  expiry_date?: string
}

interface BulkRequest {
  request_id: string
  students: StudentTarget[]
  mode: 'template' | 'text'
  template_name?: string
  template_language?: string
  template_params?: string[]
  use_student_values?: boolean
  text_message?: string
}

interface SendOutcome {
  success: boolean
  wa_message_id?: string
  error?: string
}

interface SendResult {
  student_id?: string
  log_id?: string
  phone: string
  name: string
  success: boolean
  status: TrackingStatus
  wa_message_id?: string
  error?: string
  accepted_at?: string
  failed_at?: string
  last_status_at?: string
}

interface MessageLogInsert {
  batch_id: string
  batch_index: number
  student_id: string | null
  student_name: string
  recipient_phone: string
  mode: 'template' | 'text'
  template_name: string | null
  template_language: string | null
  template_params: string[]
  text_message: string | null
  request_payload: Record<string, unknown>
  wa_message_id: string | null
  status: TrackingStatus
  provider_error: string | null
  accepted_at: string | null
  sent_at: string | null
  delivered_at: string | null
  read_at: string | null
  failed_at: string | null
  last_status_at: string | null
  last_webhook_payload: null
}

const adminClient = SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    })
  : null

const TEMPLATE_PARAMETER_COUNTS: Record<string, number> = {
  library_renewal_notice: 0,
  library_welcome_message: 1,
  library_happy_birthday: 1,
  library_concern_notice: 1,
  library_fee_reminder: 1,
  library_holiday_notice: 0,
}

function validateBulkRequest(value: unknown): string | null {
  if (value === null || typeof value !== 'object') {
    return 'Request body must be a JSON object.'
  }

  const request = value as Record<string, unknown>
  if (typeof request.request_id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(request.request_id)) {
    return 'request_id must be a UUID so retries can be deduplicated.'
  }

  if (request.mode !== 'template' && request.mode !== 'text') {
    return 'mode must be template or text.'
  }

  if (!Array.isArray(request.students) || request.students.length === 0) {
    return 'students array is required and must not be empty.'
  }

  for (const [index, student] of request.students.entries()) {
    if (student === null || typeof student !== 'object') {
      return `students[${index}] must be an object.`
    }

    const target = student as Record<string, unknown>
    if (typeof target.phone !== 'string' || !target.phone.trim()) {
      return `students[${index}].phone is required.`
    }
    if (typeof target.name !== 'string' || !target.name.trim()) {
      return `students[${index}].name is required.`
    }
    if (target.expiry_date !== undefined && typeof target.expiry_date !== 'string') {
      return `students[${index}].expiry_date must be a string.`
    }
  }

  if (request.mode === 'template') {
    if (typeof request.template_name !== 'string' || !/^[a-z0-9_]+$/.test(request.template_name.trim())) {
      return 'template_name is required and must contain only lowercase letters, numbers, and underscores.'
    }
    if (typeof request.template_language !== 'string' || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(request.template_language.trim())) {
      return 'template_language is required and must be a valid language code such as en or en_US.'
    }
    if (!Array.isArray(request.template_params) || !request.template_params.every(param => typeof param === 'string')) {
      return 'template_params must be an array of strings (use an empty array for templates without variables).'
    }

    const expectedParameterCount = TEMPLATE_PARAMETER_COUNTS[request.template_name.trim()]
    if (expectedParameterCount !== undefined && request.template_params.length !== expectedParameterCount) {
      return `Template "${request.template_name}" requires ${expectedParameterCount} body parameter(s); received ${request.template_params.length}.`
    }

    for (const [studentIndex, student] of request.students.entries()) {
      const target = student as Record<string, unknown>
      for (const [paramIndex, param] of request.template_params.entries()) {
        const value = param.trim()
        if (!value) {
          return `template_params[${paramIndex}] must not be empty.`
        }
        if (value === '{name}' && request.use_student_values === true && !(target.name as string).trim()) {
          return `students[${studentIndex}].name is required by template parameter ${paramIndex + 1}.`
        }
        if (value === '{expiry_date}' && request.use_student_values === true && !(target.expiry_date as string | undefined)?.trim()) {
          return `students[${studentIndex}].expiry_date is required by template parameter ${paramIndex + 1}.`
        }
        if (/^\{(?:name|expiry_date|phone)\}$/.test(value) && request.use_student_values !== true) {
          return `template_params[${paramIndex}] is a student placeholder but use_student_values is not enabled.`
        }
      }
    }
  } else if (typeof request.text_message !== 'string' || !request.text_message.trim()) {
    return 'text_message is required for text mode.'
  }

  return null
}

async function fingerprintRequest(request: BulkRequest): Promise<string> {
  const input = new TextEncoder().encode(JSON.stringify(request))
  const digest = await crypto.subtle.digest('SHA-256', input)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function buildIndianPhone(raw: string): string | null {
  const digits = raw.replace(/\D/g, '')

  if (/^[6-9]\d{9}$/.test(digits)) {
    return `91${digits}`
  }

  if (/^0[6-9]\d{9}$/.test(digits)) {
    return `91${digits.slice(1)}`
  }

  if (/^91[6-9]\d{9}$/.test(digits)) {
    return digits
  }

  if (digits.length > 10) {
    const lastTenDigits = digits.slice(-10)
    if (/^[6-9]\d{9}$/.test(lastTenDigits)) {
      return `91${lastTenDigits}`
    }
  }

  return null
}

async function callWhatsApp(body: Record<string, unknown>): Promise<SendOutcome> {
  const res = await fetch(WA_API_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  const json: unknown = await res.json()
  const responseBody = json !== null && typeof json === 'object'
    ? json as Record<string, unknown>
    : {}
  const messages = Array.isArray(responseBody.messages) ? responseBody.messages : []
  const firstMessage = messages[0]
  if (
    res.ok
    && firstMessage !== null
    && typeof firstMessage === 'object'
    && typeof (firstMessage as Record<string, unknown>).id === 'string'
  ) {
    return { success: true, wa_message_id: (firstMessage as Record<string, string>).id }
  }

  const providerError = responseBody.error !== null && typeof responseBody.error === 'object'
    ? responseBody.error as Record<string, unknown>
    : {}
  const providerCode = providerError.code
  const providerMessage = typeof providerError.message === 'string'
    ? providerError.message
    : JSON.stringify(json) ?? 'Unknown Meta API error'
  const providerDetails = providerError.error_data !== null && typeof providerError.error_data === 'object'
    ? (providerError.error_data as Record<string, unknown>).details
    : undefined
  const error = [
    providerCode !== undefined ? `Meta error ${providerCode}` : 'Meta error',
    providerMessage,
    typeof providerDetails === 'string' ? providerDetails : undefined,
  ].filter(Boolean).join(': ')

  return {
    success: false,
    error,
  }
}

function isMissingTemplateTranslation(error?: string): boolean {
  if (!error) return false
  return error.includes('132001') || /template name does not exist in the translation/i.test(error)
}

async function sendTemplate(
  phone: string,
  name: string,
  language: string,
  components: Array<Record<string, unknown>>
): Promise<{ outcome: SendOutcome; requestPayload: Record<string, unknown> }> {
  const requestPayload = {
    messaging_product: 'whatsapp',
    to: phone,
    type: 'template',
    template: {
      name,
      language: { code: language },
      ...(components.length > 0 ? { components } : {}),
    },
  }
  return { outcome: await callWhatsApp(requestPayload), requestPayload }
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function persistMessageLogs(logRows: MessageLogInsert[], results: SendResult[]) {
  if (!adminClient || logRows.length === 0) {
    return false
  }

  const { data, error } = await adminClient
    .from('whatsapp_message_logs')
    .insert(logRows)
    .select('id, batch_index, wa_message_id, last_status_at')

  if (error) {
    console.error('[send-whatsapp-reminder] Failed to persist message logs', error)
    return false
  }

  const byIndex = new Map<number, { id: string; wa_message_id: string | null; last_status_at: string | null }>()
  for (const row of data ?? []) {
    byIndex.set(row.batch_index, row)
  }

  for (const [index, result] of results.entries()) {
    const stored = byIndex.get(index)
    if (!stored) continue

    result.log_id = stored.id
    result.wa_message_id = stored.wa_message_id ?? result.wa_message_id
    result.last_status_at = stored.last_status_at ?? result.last_status_at
  }

  const acceptedEvents = results
    .map((result, index) => {
      const stored = byIndex.get(index)
      if (!stored) return null

      const eventAt = result.failed_at ?? result.accepted_at ?? result.last_status_at ?? new Date().toISOString()
      return {
        message_log_id: stored.id,
        wa_message_id: result.wa_message_id ?? null,
        event_type: result.status === 'failed' ? 'failed' : 'accepted',
        event_at: eventAt,
        recipient_phone: result.phone,
        payload: {
          source: 'send-whatsapp-reminder',
          status: result.status,
          error: result.error ?? null,
        },
      }
    })
    .filter(Boolean)

  if (acceptedEvents.length > 0) {
    const { error: eventError } = await adminClient
      .from('whatsapp_message_events')
      .insert(acceptedEvents as Record<string, unknown>[])

    if (eventError) {
      console.error('[send-whatsapp-reminder] Failed to persist message events', eventError)
    }
  }

  return true
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: CORS_HEADERS })
  }
  const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1]
  const caller = token && adminClient ? (await adminClient.auth.getUser(token)).data.user : null
  if (!caller || caller.app_metadata.library_suspended ||
      !['su','admin'].includes(caller.app_metadata.library_role)) {
    return new Response('Library administrator required', {status:403, headers:CORS_HEADERS})
  }


  if (req.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: CORS_HEADERS })
  }

  if (!WHATSAPP_ACCESS_TOKEN || !WHATSAPP_PHONE_NUMBER_ID) {
    return new Response(
      JSON.stringify({ error: 'Missing WHATSAPP_ACCESS_TOKEN or WHATSAPP_PHONE_NUMBER_ID secrets' }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    )
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return new Response(
      JSON.stringify({ error: 'Invalid JSON body' }),
      { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    )
  }

  const validationError = validateBulkRequest(body)
  if (validationError) {
    return new Response(
      JSON.stringify({ error: validationError }),
      { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    )
  }

  if (!adminClient) {
    return new Response(
      JSON.stringify({ error: 'Database access is required for logging and duplicate-send protection.' }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    )
  }

  const payload = body as BulkRequest
  const {
    request_id,
    students,
    mode,
    template_name,
    template_language,
    template_params,
    use_student_values,
    text_message,
  } = payload

  const requestFingerprint = await fingerprintRequest(payload)
  const { error: claimError } = await adminClient
    .from('whatsapp_request_idempotency')
    .insert({ request_id, request_fingerprint: requestFingerprint })

  if (claimError) {
    if (claimError.code !== '23505') {
      console.error('[send-whatsapp-reminder] Failed to register idempotency key', claimError)
      return new Response(
        JSON.stringify({ error: 'Unable to register this send request for duplicate protection.' }),
        { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      )
    }

    const { data: previousRequest, error: lookupError } = await adminClient
      .from('whatsapp_request_idempotency')
      .select('request_fingerprint, response')
      .eq('request_id', request_id)
      .maybeSingle()

    if (lookupError) {
      console.error('[send-whatsapp-reminder] Failed to retrieve idempotent response', lookupError)
      return new Response(
        JSON.stringify({ error: 'Unable to verify whether this send request has already completed.' }),
        { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      )
    }

    if (previousRequest?.request_fingerprint !== requestFingerprint) {
      return new Response(
        JSON.stringify({ error: 'This request_id was already used for a different message request. No messages were resent.' }),
        { status: 409, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      )
    }

    if (previousRequest?.response) {
      return new Response(
        JSON.stringify(previousRequest.response),
        { status: 200, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      )
    }

    return new Response(
      JSON.stringify({ error: 'This request is already processing or its final result is uncertain. Check its message logs before creating a new send request.' }),
      { status: 409, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    )
  }

  const batchId = crypto.randomUUID()
  const results: SendResult[] = []
  const logRows: MessageLogInsert[] = []
  let templateUnavailableError: string | null = null

  for (const [index, student] of students.entries()) {
    const phone = buildIndianPhone(student.phone)

    if (!phone) {
      const statusTimestamp = new Date().toISOString()

      results.push({
        student_id: student.student_id,
        phone: student.phone,
        name: student.name,
        success: false,
        status: 'failed',
        error: 'Invalid phone number. Use a valid 10-digit Indian mobile number.',
        failed_at: statusTimestamp,
        last_status_at: statusTimestamp,
      })

      logRows.push({
        batch_id: batchId,
        batch_index: index,
        student_id: student.student_id ?? null,
        student_name: student.name,
        recipient_phone: student.phone,
        mode,
        template_name: mode === 'template' ? (template_name ?? '').trim() : null,
        template_language: mode === 'template' ? (template_language ?? '').trim() : null,
        template_params: mode === 'template' ? (template_params ?? []) : [],
        text_message: mode === 'text' ? text_message ?? null : null,
        request_payload: {
          messaging_product: 'whatsapp',
          to: student.phone,
          type: mode,
        },
        wa_message_id: null,
        status: 'failed',
        provider_error: 'Invalid phone number. Use a valid 10-digit Indian mobile number.',
        accepted_at: null,
        sent_at: null,
        delivered_at: null,
        read_at: null,
        failed_at: statusTimestamp,
        last_status_at: statusTimestamp,
        last_webhook_payload: null,
      })

      continue
    }

    if (mode === 'template' && templateUnavailableError) {
      const statusTimestamp = new Date().toISOString()

      results.push({
        student_id: student.student_id,
        phone,
        name: student.name,
        success: false,
        status: 'failed',
        error: templateUnavailableError,
        failed_at: statusTimestamp,
        last_status_at: statusTimestamp,
      })

      logRows.push({
        batch_id: batchId,
        batch_index: index,
        student_id: student.student_id ?? null,
        student_name: student.name,
        recipient_phone: phone,
        mode,
        template_name: (template_name ?? '').trim(),
        template_language: (template_language ?? '').trim(),
        template_params: template_params ?? [],
        text_message: null,
        request_payload: {
          messaging_product: 'whatsapp',
          to: phone,
          type: 'template',
        },
        wa_message_id: null,
        status: 'failed',
        provider_error: templateUnavailableError,
        accepted_at: null,
        sent_at: null,
        delivered_at: null,
        read_at: null,
        failed_at: statusTimestamp,
        last_status_at: statusTimestamp,
        last_webhook_payload: null,
      })

      continue
    }

    try {
      let outcome: SendOutcome
      let resolvedTemplateParams: string[] = []
      let resolvedTemplateName: string | null = null
      let resolvedTemplateLanguage: string | null = null
      let resolvedTextMessage: string | null = null
      let requestPayload: Record<string, unknown>

      if (mode === 'template') {
        const name = (template_name ?? '').trim()
        const language = (template_language ?? '').trim()
        resolvedTemplateName = name

        let components: Array<Record<string, unknown>> = []
        if (template_params && template_params.length > 0) {
          resolvedTemplateParams = template_params.map(param => param.trim())
          if (use_student_values) {
            resolvedTemplateParams = resolvedTemplateParams.map(param =>
              param === '{name}' ? student.name :
              param === '{expiry_date}' ? (student.expiry_date ?? '') :
              param === '{phone}' ? student.phone : param
            )
          }

          components = [{
            type: 'body',
            parameters: resolvedTemplateParams.map(text => ({ type: 'text', text })),
          }]
        }

        const templateAttempt = await sendTemplate(phone, name, language, components)
        outcome = templateAttempt.outcome
        requestPayload = templateAttempt.requestPayload
        resolvedTemplateLanguage = language

        if (!outcome.success && isMissingTemplateTranslation(outcome.error)) {
          templateUnavailableError = outcome.error
            ? `${outcome.error}. Fix template name/language in WhatsApp Manager before retrying.`
            : 'Template is not available for the requested language. Fix template name/language in WhatsApp Manager before retrying.'
          outcome = {
            ...outcome,
            error: templateUnavailableError,
          }
        }
      } else if (mode === 'text') {
        if (!text_message) {
          outcome = { success: false, error: 'text_message required for text mode' }
          requestPayload = {
            messaging_product: 'whatsapp',
            to: phone,
            type: 'text',
            text: { body: '' },
          }
        } else {
          resolvedTextMessage = text_message
            .replace(/\{name\}/g, student.name)
            .replace(/\{expiry_date\}/g, student.expiry_date ?? '')
            .replace(/\{phone\}/g, student.phone)

          requestPayload = {
            messaging_product: 'whatsapp',
            to: phone,
            type: 'text',
            text: { body: resolvedTextMessage },
          }

          outcome = await callWhatsApp(requestPayload)
        }
      } else {
        outcome = { success: false, error: `Unknown mode: ${mode}` }
        requestPayload = {
          messaging_product: 'whatsapp',
          to: phone,
          type: 'unsupported',
        }
      }

      const statusTimestamp = new Date().toISOString()
      const status: TrackingStatus = outcome.success ? 'accepted' : 'failed'
      const result: SendResult = {
        student_id: student.student_id,
        phone,
        name: student.name,
        success: outcome.success,
        status,
        wa_message_id: outcome.wa_message_id,
        error: outcome.error,
        accepted_at: outcome.success ? statusTimestamp : undefined,
        failed_at: outcome.success ? undefined : statusTimestamp,
        last_status_at: statusTimestamp,
      }

      results.push(result)

      logRows.push({
        batch_id: batchId,
        batch_index: index,
        student_id: student.student_id ?? null,
        student_name: student.name,
        recipient_phone: phone,
        mode,
        template_name: mode === 'template' ? resolvedTemplateName : null,
        template_language: mode === 'template' ? resolvedTemplateLanguage : null,
        template_params: mode === 'template' ? resolvedTemplateParams : [],
        text_message: mode === 'text' ? resolvedTextMessage : null,
        request_payload: requestPayload,
        wa_message_id: outcome.wa_message_id ?? null,
        status,
        provider_error: outcome.error ?? null,
        accepted_at: outcome.success ? statusTimestamp : null,
        sent_at: null,
        delivered_at: null,
        read_at: null,
        failed_at: outcome.success ? null : statusTimestamp,
        last_status_at: statusTimestamp,
        last_webhook_payload: null,
      })
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      const statusTimestamp = new Date().toISOString()

      results.push({
        student_id: student.student_id,
        phone,
        name: student.name,
        success: false,
        status: 'failed',
        error: message,
        failed_at: statusTimestamp,
        last_status_at: statusTimestamp,
      })

      logRows.push({
        batch_id: batchId,
        batch_index: index,
        student_id: student.student_id ?? null,
        student_name: student.name,
        recipient_phone: phone,
        mode,
        template_name: mode === 'template' ? (template_name ?? '').trim() : null,
        template_language: mode === 'template' ? (template_language ?? '').trim() : null,
        template_params: mode === 'template' ? (template_params ?? []) : [],
        text_message: mode === 'text' ? text_message ?? null : null,
        request_payload: {
          messaging_product: 'whatsapp',
          to: phone,
          type: mode,
        },
        wa_message_id: null,
        status: 'failed',
        provider_error: message,
        accepted_at: null,
        sent_at: null,
        delivered_at: null,
        read_at: null,
        failed_at: statusTimestamp,
        last_status_at: statusTimestamp,
        last_webhook_payload: null,
      })
    }

    await sleep(80)
  }

  const trackingEnabled = await persistMessageLogs(logRows, results)
  const sent = results.filter(result => result.success).length
  const failed = results.filter(result => !result.success).length
  const responseBody = {
    sent,
    failed,
    results,
    ...(trackingEnabled ? { batch_id: batchId, tracking_enabled: true } : { tracking_enabled: false }),
  }
  const { error: completionError } = await adminClient
    .from('whatsapp_request_idempotency')
    .update({ response: responseBody, completed_at: new Date().toISOString() })
    .eq('request_id', request_id)

  if (completionError) {
    console.error('[send-whatsapp-reminder] Failed to save idempotent response', completionError)
    return new Response(
      JSON.stringify({ error: 'Messages may have been processed, but their response could not be saved. Check message logs before retrying.' }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    )
  }

  return new Response(JSON.stringify(responseBody), {
    status: 200,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
})
