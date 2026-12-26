import {
  canAccessStudent,
  getCorsHeaders,
  getRazorpayConfig,
  getServiceClient,
  isValidAmountPaise,
  jsonResponse,
  razorpayRequest,
  rupeesToPaise,
  verifyCaller,
} from '../_shared/razorpay.ts';

const ALLOWED_PURPOSES = new Set([
  'registration_fee',
  'membership_fee',
  'membership_renewal',
  'seat_booking_fee',
  'outstanding_fee',
  'partial_fee',
]);

const SHIFT_MONTHLY_RATE_PAISE: Record<string, number> = {
  full_time: 45000,
  first_half: 25000,
  second_half: 25000,
};

const ALLOWED_RENEWAL_MONTHS = new Set([1, 2, 3, 6, 12]);

function todayIstIso(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function addMonthsMinusOneDayIso(startIso: string, months: number): string {
  const d = new Date(`${startIso.slice(0, 10)}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

interface RazorpayOrderResponse {
  id?: string;
  amount?: number;
  currency?: string;
  receipt?: string;
  status?: string;
  error?: { description?: string };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: getCorsHeaders(req) });
  }
  if (req.method !== 'POST') {
    return jsonResponse(req, 405, { success: false, message: 'Method not allowed.' });
  }

  let keyId = '';
  let keySecret = '';
  try {
    ({ keyId, keySecret } = getRazorpayConfig());
  } catch {
    return jsonResponse(req, 500, {
      success: false,
      message: 'Payment gateway is not configured on the server.',
    });
  }

  let admin;
  try {
    admin = getServiceClient();
  } catch {
    return jsonResponse(req, 500, { success: false, message: 'Server configuration error.' });
  }

  const caller = await verifyCaller(req, admin);
  if (!caller) {
    return jsonResponse(req, 401, {
      success: false,
      message: 'Your session has expired. Please log in again.',
    });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return jsonResponse(req, 400, { success: false, message: 'Invalid JSON request body.' });
  }

  const studentId = typeof body['student_id'] === 'string' ? body['student_id'].trim() : '';
  const feeId = typeof body['fee_id'] === 'string' && body['fee_id'].trim() ? body['fee_id'].trim() : null;
  const purpose = typeof body['payment_purpose'] === 'string' ? body['payment_purpose'].trim() : 'outstanding_fee';
  const amountPaise = body['amount_paise'];
  const idempotencyKey = typeof body['idempotency_key'] === 'string' ? body['idempotency_key'].trim() : '';
  const seatNo = Number.isInteger(body['seat_no']) ? Number(body['seat_no']) : null;
  const shiftType = typeof body['shift_type'] === 'string' ? body['shift_type'].trim() : null;
  const renewalMonthsRaw = body['renewal_months'];
  const validFrom = typeof body['valid_from'] === 'string' ? body['valid_from'].trim() : null;
  const validUntil = typeof body['valid_until'] === 'string' ? body['valid_until'].trim() : null;

  if (!studentId || !idempotencyKey || idempotencyKey.length > 128) {
    return jsonResponse(req, 400, {
      success: false,
      message: 'Missing required payment order fields.',
    });
  }

  if (!ALLOWED_PURPOSES.has(purpose)) {
    return jsonResponse(req, 400, { success: false, message: 'Unsupported payment purpose.' });
  }

  if (!isValidAmountPaise(amountPaise)) {
    return jsonResponse(req, 400, {
      success: false,
      message: 'Amount must be an integer of at least 100 paise (₹1.00).',
    });
  }

  const allowed = await canAccessStudent(admin, caller, studentId);
  if (!allowed) {
    return jsonResponse(req, 403, {
      success: false,
      message: 'You are not authorized to create a payment for this student.',
    });
  }

  // Idempotency: return existing eligible order if already created with this key
  const { data: existingOrder } = await admin
    .from('payment_orders')
    .select('razorpay_order_id, amount_paise, currency, receipt, status, student_id')
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  if (existingOrder) {
    if (existingOrder.student_id !== studentId) {
      return jsonResponse(req, 409, { success: false, message: 'Conflicting payment request.' });
    }
    return jsonResponse(req, 200, {
      success: true,
      order_id: existingOrder.razorpay_order_id,
      amount: existingOrder.amount_paise,
      currency: existingOrder.currency,
      key_id: keyId,
      receipt: existingOrder.receipt,
      payment_status: existingOrder.status,
    });
  }

  // Verify student exists and check actual outstanding fee amount
  const { data: student, error: studentError } = await admin
    .from('library_students')
    .select('id, status, payment_pending, pending_payment_amount')
    .eq('id', studentId)
    .maybeSingle();

  if (studentError || !student) {
    return jsonResponse(req, 404, { success: false, message: 'Student record not found.' });
  }

  // Determine seat number, shift, and authoritative expiry for receipt/renewal records
  let resolvedSeatNo = seatNo;
  let resolvedShift = shiftType;
  let resolvedValidFrom = validFrom;
  let resolvedValidUntil = validUntil;
  let currentExpiry: string | null = null;

  const { data: seats } = await admin
    .from('library_seats')
    .select('seat_no, full_time_student_id, full_time_expiry, first_half_student_id, first_half_expiry, second_half_student_id, second_half_expiry')
    .or(
      `full_time_student_id.eq.${studentId},first_half_student_id.eq.${studentId},second_half_student_id.eq.${studentId}`,
    )
    .limit(1);
  const assignedSeat = seats?.[0];
  if (assignedSeat) {
    resolvedSeatNo = resolvedSeatNo ?? assignedSeat.seat_no;
    if (assignedSeat.full_time_student_id === studentId) {
      resolvedShift = resolvedShift ?? 'full_time';
      currentExpiry = assignedSeat.full_time_expiry;
    } else if (assignedSeat.first_half_student_id === studentId) {
      resolvedShift = resolvedShift ?? 'first_half';
      currentExpiry = assignedSeat.first_half_expiry;
    } else {
      resolvedShift = resolvedShift ?? 'second_half';
      currentExpiry = assignedSeat.second_half_expiry;
    }
  }

  const outstandingPaise = rupeesToPaise(student.pending_payment_amount);
  if (purpose === 'outstanding_fee' || purpose === 'partial_fee') {
    if (outstandingPaise <= 0) {
      return jsonResponse(req, 400, {
        success: false,
        message: 'No outstanding fee balance is due for this student.',
      });
    }
    if (amountPaise > outstandingPaise) {
      return jsonResponse(req, 400, {
        success: false,
        message: `Requested amount exceeds the outstanding balance of ₹${(outstandingPaise / 100).toFixed(2)}.`,
      });
    }
  } else if (purpose === 'membership_renewal') {
    if (!assignedSeat || !resolvedShift || !SHIFT_MONTHLY_RATE_PAISE[resolvedShift]) {
      return jsonResponse(req, 400, {
        success: false,
        message: 'No assigned seat found to renew. Please contact the library desk.',
      });
    }
    const months = Number.isInteger(renewalMonthsRaw) ? Number(renewalMonthsRaw) : 1;
    if (!ALLOWED_RENEWAL_MONTHS.has(months)) {
      return jsonResponse(req, 400, {
        success: false,
        message: 'Select a valid renewal duration (1, 2, 3, 6, or 12 months).',
      });
    }
    const expectedPaise = SHIFT_MONTHLY_RATE_PAISE[resolvedShift] * months;
    if (!caller.isStaff && amountPaise !== expectedPaise) {
      return jsonResponse(req, 400, {
        success: false,
        message: `Renewal amount mismatch. Expected ₹${(expectedPaise / 100).toFixed(2)} for ${months} month${months === 1 ? '' : 's'}.`,
      });
    }
    const today = todayIstIso();
    const startBase =
      currentExpiry && currentExpiry.slice(0, 10) >= today
        ? addDaysIso(currentExpiry, 1)
        : today;
    resolvedValidFrom = resolvedValidFrom ?? startBase;
    resolvedValidUntil = resolvedValidUntil ?? addMonthsMinusOneDayIso(startBase, months);
    resolvedSeatNo = assignedSeat.seat_no;
  } else if (!caller.isStaff) {
    // Other non-staff fee types require an explicit staff-created fee balance or staff initiation
    return jsonResponse(req, 403, {
      success: false,
      message: 'Please contact the library desk to set up this fee before paying online.',
    });
  }

  const receipt = `LIB_${Date.now().toString(36).toUpperCase()}_${crypto.randomUUID().slice(0, 6).toUpperCase()}`.slice(0, 40);

  let rzpRes;
  try {
    rzpRes = await razorpayRequest<RazorpayOrderResponse>(
      '/orders',
      {
        method: 'POST',
        body: JSON.stringify({
          amount: amountPaise,
          currency: 'INR',
          receipt,
          notes: {
            student_id: studentId,
            payment_purpose: purpose,
            ...(feeId ? { fee_id: feeId } : {}),
          },
        }),
      },
      keyId,
      keySecret,
    );
  } catch {
    return jsonResponse(req, 502, {
      success: false,
      message: 'Unable to connect to the payment gateway.',
    });
  }

  if (!rzpRes.ok || !rzpRes.data.id) {
    return jsonResponse(req, 502, {
      success: false,
      message: 'Payment gateway could not create the order. Please try again.',
    });
  }

  const { error: insertError } = await admin.from('payment_orders').insert({
    student_id: studentId,
    fee_id: feeId,
    razorpay_order_id: rzpRes.data.id,
    amount_paise: amountPaise,
    currency: 'INR',
    receipt,
    payment_purpose: purpose,
    seat_no: resolvedSeatNo,
    shift_type: resolvedShift,
    valid_from: resolvedValidFrom,
    valid_until: resolvedValidUntil,
    status: 'created',
    idempotency_key: idempotencyKey,
    created_by: caller.userId,
  });

  if (insertError) {
    return jsonResponse(req, 500, {
      success: false,
      message: 'Order was created but could not be stored. Please check payment status before retrying.',
    });
  }

  return jsonResponse(req, 200, {
    success: true,
    order_id: rzpRes.data.id,
    amount: amountPaise,
    currency: 'INR',
    key_id: keyId,
    receipt,
    payment_status: 'created',
  });
});
