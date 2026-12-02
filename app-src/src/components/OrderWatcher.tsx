// While the customer has the app open, shows a themed message the moment one of THEIR packages changes state.
// (Push notifications and emails cover the times the app is closed.) Renders nothing.
import { useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../state/auth';
import { toast, Kind } from './Dialog';

const say: Record<string, { title: string; body: (n: string) => string; kind: Kind }> = {
  paid:            { title: 'Payment received', body: (n) => `Order ${n} is confirmed. The shop will start preparing it.`, kind: 'success' },
  processing:      { title: 'The shop is preparing your order', body: (n) => `Order ${n} is being packed.`, kind: 'info' },
  ready:           { title: 'Your order is packed', body: (n) => `Order ${n} is ready and waiting for delivery.`, kind: 'info' },
  assigned:        { title: 'A rider is assigned', body: (n) => `Order ${n} has been given to a rider.`, kind: 'info' },
  dispatched:      { title: 'Your order has been shipped', body: (n) => `Order ${n} has left the shop.`, kind: 'info' },
  in_transit:      { title: 'Picked up and on its way', body: (n) => `Order ${n} is on its way to you. Open Orders to see your delivery code.`, kind: 'info' },
  awaiting_pickup: { title: 'Ready for pickup', body: (n) => `Order ${n} is ready for you to collect.`, kind: 'success' },
  delivered:       { title: 'Delivered. Enjoy!', body: (n) => `Order ${n} has arrived. We hope you love it.`, kind: 'success' },
  cancelled:       { title: 'An order was cancelled', body: (n) => `Order ${n} has been cancelled.`, kind: 'warn' },
};

export function OrderWatcher() {
  const { session } = useAuth();
  const uid = session?.user?.id;

  useEffect(() => {
    if (!uid) return;
    const channel = supabase.channel(`my-packages-${uid}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'packages' }, async (payload: any) => {
        const next = payload.new, prev = payload.old;
        if (!next?.status || !prev?.status || next.status === prev.status || !say[next.status]) return;
        // The feed also carries shops' and riders' packages. Only the buyer gets this message.
        const { data: order } = await supabase.from('orders').select('buyer_id, order_number').eq('id', next.order_id).maybeSingle();
        if (!order || order.buyer_id !== uid) return;
        const m = say[next.status];
        toast(m.title, m.body(order.order_number ?? ''), m.kind);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [uid]);

  return null;
}
