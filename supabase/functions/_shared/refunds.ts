// Pure helpers for refunds sent through Paystack (testable anywhere).

// Paystack refund statuses: pending, processing, needs-attention, processed, failed.
export type RefundState = 'processing' | 'needs_attention' | 'succeeded' | 'failed';
export function mapRefundStatus(s: unknown): RefundState {
  switch (String(s ?? '').toLowerCase()) {
    case 'processed': return 'succeeded';
    case 'failed': return 'failed';
    case 'needs-attention': case 'needs_attention': return 'needs_attention';
    default: return 'processing';          // pending, processing, or anything new: wait for the webhook
  }
}

// A message an admin can act on, from what Paystack said.
export function friendlyRefundFailure(message?: string | null): string {
  const m = String(message ?? '').toLowerCase();
  if (m.includes('insufficient') || m.includes('balance')) return 'The Paystack balance is too low to send this refund. Top up the balance or wait for more sales to settle, then try again.';
  if (m.includes('already') && m.includes('refund')) return 'Paystack says this payment was already fully refunded. Check the Paystack dashboard.';
  if (m.includes('transaction') && (m.includes('not found') || m.includes('invalid'))) return 'Paystack could not find the original payment. Check the Paystack dashboard.';
  if (m.includes('exceed')) return 'The amount is more than the payment allows.';
  if (m.includes('key') || m.includes('unauthor') || m.includes('forbidden')) return 'The Paystack key was not accepted. Check PAYSTACK_SECRET_KEY.';
  return message ? `Paystack did not accept the refund: ${String(message).slice(0, 160)}` : 'Paystack did not accept the refund.';
}

export const REFUND_ERRORS: Record<string, string> = {
  bad_amount: 'Enter an amount greater than zero.',
  bad_bearer: 'Choose who bears the cost of the refund.',
  not_found: 'This return could not be found.',
  bad_status: 'A refund can be sent only after the return has been approved (or an appeal is being decided). It may also be refunded already.',
  already_refunded: 'A refund for this return is already being processed or is complete.',
  no_payment: 'No successful payment was found for this order.',
  too_much: 'The amount is more than can still be refunded for this item or payment.',
};
