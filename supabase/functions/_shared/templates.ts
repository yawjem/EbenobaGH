// What customers are told when a package changes status. Edit the wording here.
// `channels` also controls cost: SMS is the only paid channel, so "payment received"
// is push + email only; every shipping step also goes by SMS.
export type Channel = 'push' | 'sms' | 'email';
export type Message = { title: string; body: string; channels: Channel[]; sms?: string };   // sms = a shorter text for the SMS channel (SMS is paid per message part)
// Where the email button leads, for shop owners and admins (customers use the app).
export const LINKS: Record<string, [string, string | ((p: P) => string)]> = {
  seller_new_order: ['Open my orders', '/seller/orders'], rider_new_assignment: ['Open rider portal', '/rider'], seller_orders_overdue: ['Open my orders', '/seller/orders'],
  admin_slip_flag: ['Review flagged slips', '/admin/slip-flags'],
  seller_new_review: ['View reviews', (p) => `/seller/reviews${p.product_id ? `?product=${p.product_id}` : ''}`],
  review_reminder: ['Write a review', (p) => (p.order_id ? `/orders/${p.order_id}` : '/orders')],
};

export type P = { amount_text?: string; where_text?: string; order_number?: string; shop_name?: string; reason?: string | null; pin?: string | null; courier_name?: string | null; tracking_number?: string | null; rider_name?: string | null; delivery_method?: string | null; amount?: number | string | null; count?: number | null; oldest_hours?: number | null; order_numbers?: string[] | null; product_id?: string | null; order_id?: string | null; product_title?: string | null; rating?: number | null; comment?: string | null; more_items?: number | null };

const courier = (p: P) =>
  p.courier_name ? ` Courier: ${p.courier_name}${p.tracking_number ? `, tracking no. ${p.tracking_number}` : ''}.` : '';

export function messageFor(kind: string, p: P): Message | null {
  const n = p.order_number ?? 'your order';
  const from = p.shop_name ? ` from ${p.shop_name}` : '';
  switch (kind) {
    case 'package_paid':
      return { title: 'Payment received', body: `Thank you! Payment for order ${n} was received. Your items are being prepared.`, channels: ['push', 'email'] };
    case 'package_processing':
      return { title: 'The shop is preparing your order', body: `${p.shop_name ?? 'The shop'} is packing your items (order ${n}). A notification follows as soon as it is ready.`, channels: ['push', 'email'] };
    case 'package_ready':
      return { title: 'Waiting to be shipped', body: `Your package${from} (order ${n}) is packed and waiting to be shipped.`, channels: ['push', 'sms', 'email'] };
    case 'package_assigned': {
      const who = p.rider_name ? `rider ${p.rider_name}` : 'an Ebenoba rider';
      return { title: 'A rider is assigned', body: `Your package${from} (order ${n}) has been given to ${who}. Another update follows once it has been picked up.`, channels: ['push', 'email'] };
    }
    case 'package_dispatched':
      return { title: 'Your package has shipped', body: `Your package${from} (order ${n}) has been shipped.${courier(p)}`, channels: ['push', 'sms', 'email'] };
    case 'package_in_transit':
      return { title: 'Your package is on its way', body: `Your package${from} (order ${n}) ${p.delivery_method === 'rider' ? 'has been picked up and ' : ''}is on its way to you.${courier(p)}${p.pin ? ` Your delivery code is ${p.pin}. Give it to the rider only when you have your items.` : ''}`, channels: ['push', 'sms', 'email'] };
    case 'package_awaiting_pickup':
      return { title: 'Ready for pickup', body: `Your package${from} (order ${n}) is waiting to be picked up. Please bring your order number.`, channels: ['push', 'sms', 'email'] };
    case 'package_delivered':
      return { title: 'Delivered', body: `Your package${from} (order ${n}) has been delivered. Enjoy! Rate your purchase in the app.`, channels: ['push', 'sms', 'email'] };
    case 'package_cancelled':
      return { title: 'Package cancelled', body: `Your package${from} (order ${n}) was cancelled. If you paid, contact support for help with a refund.`, channels: ['push', 'sms', 'email'] };
    // Shop owners and riders
    case 'seller_new_order':
      return { title: 'New order', body: `You have a new paid order ${n}${p.amount != null && p.amount !== '' ? ` worth GH₵${Number(p.amount).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''}. Open your orders, pack it and mark it ready; a packing slip is ready to print once it is packed.`, channels: ['push', 'email', 'sms'],
        sms: `New paid order ${n}${p.amount != null && p.amount !== '' ? ` (GH₵${Number(p.amount).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})` : ''}. Open the app or shopebenoba.com/seller/orders to pack it.` };
    case 'rider_new_assignment':
      return { title: 'New delivery assigned', body: `A delivery has been assigned to you: order ${n}${p.shop_name ? `, collect from ${p.shop_name}` : ''}${p.where_text ? `, deliver to ${p.where_text}` : ''}. Open the rider portal for the address and the buyer's phone number.`, channels: ['push', 'sms'],
        sms: `New delivery: order ${n}${p.shop_name ? `, collect from ${p.shop_name}` : ''}${p.where_text ? `, deliver to ${p.where_text}` : ''}. Open shopebenoba.com/rider for details.` };
    case 'seller_orders_overdue': {
      const c = Number(p.count ?? 1); const list = (p.order_numbers ?? []).join(', ');
      return { title: c === 1 ? 'An order is waiting for you' : `${c} orders are waiting for you`,
        body: `${c === 1 ? 'An order has' : `${c} orders have`} been waiting for more than 24 hours without being started${list ? `: ${list}` : ''}${c > (p.order_numbers ?? []).length ? ' and more' : ''}. Customers have already paid. Please start packing, or cancel an order if the items cannot be supplied.`, channels: ['push', 'email'] };
    }
    case 'seller_new_review': {
      const stars = '★'.repeat(Math.max(0, Math.min(5, Number(p.rating ?? 0)))) + '☆'.repeat(5 - Math.max(0, Math.min(5, Number(p.rating ?? 0))));
      const what = p.product_title ? `“${p.product_title}”` : 'one of your products';
      return { title: `New review: ${stars}`, body: `A customer reviewed ${what}${p.comment ? `: “${p.comment}”` : '.'} Open My Shop and tap View reviews to read it.`, channels: ['push', 'email'] };
    }
    case 'review_reminder': {
      const t = (p.product_title ?? 'your item').length > 60 ? `${(p.product_title as string).slice(0, 59)}…` : (p.product_title ?? 'your item');
      const more = Number(p.more_items ?? 0);
      return { title: `How was “${t}”?`, body: `Your order ${n} was delivered. Drop a quick review on “${t}” to help other buyers${more > 0 ? ` (you can also review the other ${more === 1 ? 'item' : `${more} items`} in this package)` : ''}. It only takes a minute.`, channels: ['push', 'email'] };
    }
    case 'admin_slip_flag':
      return { title: 'Packing slip flagged', body: `${p.shop_name ?? 'A seller'} reported a problem on the packing slip for order ${n}${p.reason ? `: "${p.reason}"` : ''}. Please check the order details.`, channels: ['push', 'email'] };
    case 'seller_approved':
      return { title: 'Your shop is approved', body: `${p.shop_name ?? 'Your shop'} is live on Ebenoba GH. Open the My Shop tab to add your products.`, channels: ['push', 'email'] };
    case 'seller_rejected':
      return { title: 'Shop application update', body: `${p.shop_name ?? 'The shop'} could not be approved yet.${p.reason ? ` Reason: ${p.reason}.` : ''} You can update your details and apply again.`, channels: ['push', 'email'] };
    // Payouts to shops. SMS is included: it only goes out once SMS is live and the owner has a phone number.
    case 'payout_sent':
      return { title: 'Your payout has been sent', body: `${p.amount_text ?? 'Your payout'} was sent to your ${p.where_text ?? 'payout account'}. It should reach you shortly.`, channels: ['push', 'email', 'sms'] };
    case 'payout_reversed':
      return { title: 'Your payout did not arrive', body: `The ${p.amount_text ?? ''} sent to your ${p.where_text ?? 'payout account'} came back. Open My Shop > Payout details and check the number and the account name. The payout will be sent again.`.replace('  ', ' '), channels: ['push', 'email', 'sms'] };
    // Returns (damaged in transport). The customer's own notices go by push and email; the shop owner's by push only.
    case 'seller_return_requested':
      return { title: 'Return request', body: `A customer reported damage in transport on order ${n}. Open My Shop > Orders > Returns to see the photo and respond within 48 hours.`, channels: ['push'] };
    case 'return_approved':
      return { title: 'Return approved', body: `The return for order ${n} was approved.${p.reason ? ` Note: ${p.reason}.` : ''} Ebenoba GH support will arrange the next step.`, channels: ['push', 'email'] };
    case 'return_rejected':
      return { title: 'Return not approved', body: `The return for order ${n} was not approved.${p.reason ? ` Reason: ${p.reason}.` : ''} The decision can be appealed from the order page in the app.`, channels: ['push', 'email'] };
    case 'return_refunded':
      return { title: 'Refund issued', body: `A refund for order ${n} has been issued. It can take a few days to show on the original payment method.`, channels: ['push', 'email'] };
    default:
      return null;
  }
}

// Price-drop push, personalised from what the customer actually did (only people who allowed tracking get here).
export type PromoCtx = {
  firstName?: string | null; title: string; discountPct: number; price: string; was: string;
  views?: number; seconds?: number;
};
export function promoMessage(c: PromoCtx): { title: string; body: string } {
  const hi = c.firstName ? `${c.firstName}, ` : '';
  const short = c.title.length > 40 ? c.title.slice(0, 39) + '…' : c.title;
  const views = c.views ?? 0, secs = c.seconds ?? 0;
  if (views >= 3)
    return { title: `${hi}${short} is ${c.discountPct}% off`,
             body: `You have looked at it ${views} times. Now ${c.price} (was ${c.was}). Grab it before it is gone.` };
  if (secs >= 90)
    return { title: `${hi}still thinking about it?`,
             body: `${short} just dropped ${c.discountPct}%: now ${c.price} (was ${c.was}).` };
  return { title: `${hi}${c.discountPct}% off ${short}`, body: `Now ${c.price} (was ${c.was}). Tap to see it.` };
}

// Login code SMS (one message, under 160 characters)
export const otpMessage = (code: string) => `Ebenoba GH: your login code is ${code}. Never share it with anyone.`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

// Progress strip shown in the email: which of the five steps the package has reached.
const STEPS = ['Confirmed', 'Packed', 'Rider assigned', 'On its way', 'Delivered'];
const STEP_OF: Record<string, number> = {
  package_paid: 0, package_processing: 0, package_ready: 1, package_assigned: 2,
  package_dispatched: 3, package_in_transit: 3, package_delivered: 4,
};
const tracker = (kind?: string) => {
  const at = kind !== undefined ? STEP_OF[kind] : undefined;
  if (at === undefined) return '';
  const cells = STEPS.map((label, i) => {
    const done = i <= at;
    return `<td align="center" style="width:20%;padding:0 2px"><div style="height:6px;border-radius:3px;background:${done ? '#D50100' : '#EDE7E8'}"></div>`
      + `<div style="font-size:11px;margin-top:6px;color:${i === at ? '#88050D' : '#6B6466'};font-weight:${i === at ? 'bold' : 'normal'}">${label}</div></td>`;
  }).join('');
  return `<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:22px"><tr>${cells}</tr></table>`;
};

export const emailHtml = (name: string | null, m: Message, kind?: string, payload: P = {}) => `<!doctype html><html><body style="margin:0;background:#FAF7F7;font-family:Arial,Helvetica,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table width="520" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:14px;overflow:hidden;border:1px solid #EDE7E8">
<tr><td style="background:#D50100;color:#fff;padding:18px 24px;font-size:20px;font-weight:bold">Ebenoba GH</td></tr>
<tr><td style="padding:24px;color:#1F1A1B;font-size:15px;line-height:22px">
<div style="font-size:18px;font-weight:bold;color:#88050D;margin-bottom:10px">${esc(m.title)}</div>
${name ? `<div>Hi ${esc(name.split(' ')[0])},</div>` : ''}<div style="margin-top:8px">${esc(m.body)}</div>
${tracker(kind)}
${kind && LINKS[kind] ? `<div style="margin-top:22px"><a href="${(Deno.env.get('SITE_URL') ?? 'https://shopebenoba.com').replace(/\/$/, '')}${typeof LINKS[kind][1] === 'function' ? (LINKS[kind][1] as (p: P) => string)(payload) : LINKS[kind][1]}" style="background:#D50100;color:#fff;text-decoration:none;padding:12px 20px;border-radius:999px;font-weight:bold;display:inline-block">${LINKS[kind][0]}</a></div><div style="margin-top:14px;color:#6B6466;font-size:12px">You can also use the Ebenoba GH app.</div>`
  : `<div style="margin-top:22px;color:#6B6466;font-size:12px">Open the Ebenoba GH app and tap Orders to follow your package at any time.</div>`}</td></tr>
<tr><td style="background:#FAF7F7;color:#6B6466;font-size:11px;padding:14px 24px;text-align:center">Ebenoba GH · Ghana's marketplace. Need help? Reply to this email.</td></tr>
</table></td></tr></table></body></html>`;
