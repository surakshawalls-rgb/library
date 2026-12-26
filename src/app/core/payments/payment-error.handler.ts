export function formatPaymentError(error: unknown, fallback = 'Unable to connect to the payment gateway.'): string {
  if (!error) return fallback;
  const raw =
    typeof error === 'string'
      ? error
      : typeof (error as { message?: unknown }).message === 'string'
        ? String((error as { message: string }).message)
        : '';

  const text = raw.toLowerCase();
  if (text.includes('session') || text.includes('401') || text.includes('jwt') || text.includes('unauthorized')) {
    return 'Your session has expired. Please log in again.';
  }
  if (text.includes('not configured') || text.includes('config')) {
    return 'Online payment is not yet configured on the server. Please pay at the library desk.';
  }
  if (text.includes('amount') && (text.includes('100') || text.includes('exceed') || text.includes('outstanding'))) {
    return raw;
  }
  if (text.includes('verification failed') || text.includes('signature')) {
    return 'Payment verification failed. Please contact the library desk with your payment ID.';
  }
  if (text.includes('network') || text.includes('fetch') || text.includes('failed to send')) {
    return 'Unable to connect to the payment gateway.';
  }
  if (text.includes('timeout') || text.includes('abort')) {
    return 'Your payment is being processed. Please check the payment status before trying again.';
  }
  if (text.includes('not authorized') || text.includes('403') || text.includes('access denied')) {
    return 'You are not authorized to perform this payment action.';
  }
  if (text.includes('cancel') || text.includes('dismiss')) {
    return 'Payment cancelled.';
  }
  return raw && raw.length <= 160 && !raw.includes('Error:') && !raw.includes('stack')
    ? raw
    : fallback;
}
