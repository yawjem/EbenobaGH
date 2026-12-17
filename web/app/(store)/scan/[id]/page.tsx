'use client';
// Opened by the QR code on a packing slip. Sends each signed-in person to the right place; strangers see nothing.
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';

export default function Scan() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [msg, setMsg] = useState('Opening the order…');
  useEffect(() => {
    (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return router.replace(`/signin?next=${encodeURIComponent(`/scan/${id}`)}`);
      const [{ data: prof }, { data: pk }] = await Promise.all([
        supabase.from('profiles').select('role').eq('id', session.user.id).maybeSingle(),
        supabase.from('packages').select('id,order_id').eq('id', id).maybeSingle(),
      ]);
      if (prof?.role === 'rider') return router.replace('/rider');
      if (!pk) return setMsg('This order is not available to your account. Only the shop, the delivery team, the buyer and Ebenoba GH staff can open it.');
      const role = prof?.role;
      if (role === 'admin') return router.replace(`/admin/orders/${pk.order_id}`);
      if (role === 'seller') return router.replace(`/seller/orders/${pk.id}/slip`);
      router.replace(`/orders/${pk.order_id}`);
    })();
  }, [id, router]);
  return <div className="st-empty" style={{ padding: 40, textAlign: 'center' }}><p>{msg}</p></div>;
}
