'use client';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { loadBanks, payoutSummary, PayoutSummary, useMyShop, weekdayName } from '@/lib/seller';

const NETWORKS = ['MTN', 'Telecel', 'AT'];
export default function PayoutDetails() {
  const { shop } = useMyShop();
  const [method, setMethod] = useState<'momo' | 'bank'>('momo');
  const [f, setF] = useState({ momo_network: 'MTN', momo_number: '', bank_name: '', bank_code: '', bank_account_number: '', account_name: '' });
  const [sum, setSum] = useState<PayoutSummary | null>(null); const [loaded, setLoaded] = useState(false);
  const [banks, setBanks] = useState<{ name: string; code: string }[] | null>(null); const [bankErr, setBankErr] = useState(false);
  const [busy, setBusy] = useState(false); const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);

  useEffect(() => {
    if (!shop) return;
    payoutSummary().then(setSum);
    supabase.from('shop_payout_details').select('*').eq('shop_id', shop.id).maybeSingle().then(({ data }) => {
      if (data) {
        setMethod(data.payout_method === 'bank' ? 'bank' : 'momo');
        setF({ momo_network: data.momo_network ?? 'MTN', momo_number: data.momo_number ?? '', bank_name: data.bank_name ?? '', bank_code: data.bank_code ?? '', bank_account_number: data.bank_account_number ?? '', account_name: data.account_name ?? '' });
      }
      setLoaded(true);
    });
  }, [shop?.id]);
  useEffect(() => { if (method === 'bank' && banks === null) loadBanks().then((b) => { setBanks(b); setBankErr(!b.length); }); }, [method]);
  const list = useMemo(() => { const b = banks ?? []; return f.bank_code && !b.some((x) => x.code === f.bank_code) ? [{ name: f.bank_name, code: f.bank_code }, ...b] : b; }, [banks, f.bank_code, f.bank_name]);

  if (!shop || !loaded) return <div className="st-skel" style={{ height: 260 }} />;
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null);
    const name = f.account_name.trim();
    if (name.length < 3) return setMsg({ ok: false, t: 'Enter the account name exactly as it is registered on the account.' });
    let row: any = { shop_id: shop.id, payout_method: method, account_name: name };
    if (method === 'momo') {
      const n = f.momo_number.replace(/\s/g, '');
      if (!/^0\d{9}$/.test(n)) return setMsg({ ok: false, t: 'Check the mobile money number. Use the 10-digit number, e.g. 0241234567.' });
      row = { ...row, momo_network: f.momo_network, momo_number: n };
    } else {
      const n = f.bank_account_number.replace(/\s/g, '');
      if (!f.bank_code) return setMsg({ ok: false, t: 'Choose the bank.' });
      if (!/^\d{6,20}$/.test(n)) return setMsg({ ok: false, t: 'Check the account number. Use digits only.' });
      row = { ...row, bank_name: f.bank_name, bank_code: f.bank_code, bank_account_number: n };
    }
    setBusy(true);
    const { error } = await supabase.from('shop_payout_details').upsert(row);
    setBusy(false);
    setMsg(error ? { ok: false, t: 'Could not save: ' + error.message } : { ok: true, t: 'Saved. Payouts will be sent to this account.' });
  };
  return (
    <form onSubmit={save} style={{ maxWidth: 560 }}>
      <h1>Payout details</h1>
      <div className="st-note gold"><b>How payouts work</b><p style={{ margin: '6px 0 0' }}>Payouts are sent every {weekdayName(sum?.weekday ?? 3)} for delivered orders, once the {sum?.hold_days ?? 7}-day return period has passed.{sum ? ` The smallest payout is GH₵ ${sum.minimum}. Smaller balances roll over to the next week.` : ''}</p></div>
      <label className="sc-lab">Pay by</label>
      <div className="st-filters">
        <button type="button" className={`st-chip ${method === 'momo' ? 'on' : ''}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setMethod('momo')}>Mobile money</button>
        <button type="button" className={`st-chip ${method === 'bank' ? 'on' : ''}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setMethod('bank')}>Bank account</button>
      </div>
      {method === 'momo' ? <>
        <label className="sc-lab">Network</label>
        <div className="st-filters">{NETWORKS.map((n) => <button type="button" key={n} className={`st-chip ${f.momo_network === n ? 'on' : ''}`} style={{ border: 0, cursor: 'pointer' }} onClick={() => setF({ ...f, momo_network: n })}>{n}</button>)}</div>
        <label className="sc-lab">Mobile money number</label>
        <input className="st-input" inputMode="tel" placeholder="0241234567" value={f.momo_number} onChange={(e) => setF({ ...f, momo_number: e.target.value })} />
      </> : <>
        <label className="sc-lab">Bank</label>
        <select className="st-input" value={f.bank_code} onChange={(e) => { const b = list.find((x) => x.code === e.target.value); setF({ ...f, bank_code: b?.code ?? '', bank_name: b?.name ?? '' }); }}>
          <option value="">{banks === null ? 'Loading banks…' : 'Choose the bank'}</option>{list.map((b) => <option key={b.code} value={b.code}>{b.name}</option>)}</select>
        {bankErr && <small style={{ color: 'var(--primary)' }}>The list of banks could not be loaded. Check the internet connection and refresh the page.</small>}
        <label className="sc-lab">Account number</label>
        <input className="st-input" inputMode="numeric" placeholder="Account number" value={f.bank_account_number} onChange={(e) => setF({ ...f, bank_account_number: e.target.value })} />
      </>}
      <label className="sc-lab">Account name</label>
      <input className="st-input" placeholder="Name exactly as registered" value={f.account_name} onChange={(e) => setF({ ...f, account_name: e.target.value })} />
      <small className="muted">If the name or number is wrong, the money cannot reach the seller. Please check it twice.</small>
      <div className="st-note gold" style={{ fontSize: 13 }}>For protection, payouts are paused for 48 hours after these details are changed. Only the shop owner and Ebenoba GH can see them.</div>
      {msg && <div className={`st-note ${msg.ok ? 'ok' : 'err'}`}>{msg.t}</div>}
      <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
    </form>
  );
}
