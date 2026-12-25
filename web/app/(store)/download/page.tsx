import { serverDb } from '@/lib/server';

export const revalidate = 60;
export const metadata = { title: 'Get the Android app', description: 'Download the Ebenoba GH app for Android: order alerts, live delivery tracking and the Ebo shopping assistant.' };

const PERKS: { icon: string; title: string; text: string }[] = [
  { icon: '🔔', title: 'Instant alerts', text: 'Order updates, delivery progress and offers arrive as notifications on your phone, even when the app is closed.' },
  { icon: '📍', title: 'Delivery you can follow', text: 'Pin your exact door on the map and follow each package, with a delivery code that confirms the hand-over.' },
  { icon: '🤖', title: 'Ebo, always one tap away', text: 'The shopping assistant sits on the home screen. Ask it to help you find what you need.' },
  { icon: '📸', title: 'Camera built in', text: 'Sellers add products from a photo with Smart Add. Buyers can report an item that broke in transport with a live photo.' },
  { icon: '🖨️', title: 'Seller tools in your pocket', text: 'Receive new-order and review alerts, print packing slips and reply to reviews from your phone.' },
];

export default async function Download() {
  const { data } = await serverDb().from('platform_settings').select('key,value').in('key', ['apk_url', 'apk_version']);
  const v = Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value]));
  const url = typeof v.apk_url === 'string' ? v.apk_url.trim() : '';
  const version = typeof v.apk_version === 'string' ? v.apk_version.trim() : '';
  return (
    <>
      <section className="st-dl-hero">
        <img src="/logo.jpg" alt="Ebenoba GH" width={96} height={96} />
        <h1>Shop and sell on Ebenoba GH, from your phone</h1>
        <p>The Android app, free to download.</p>
        {url ? (
          <>
            <a className="btn st-dl-btn" href={url} download>⬇ Download the app{version ? ` (v${version})` : ''}</a>
            <p className="muted small">For Android phones. About a minute to install.</p>
          </>
        ) : (
          <>
            <span className="btn st-dl-btn" aria-disabled="true" style={{ opacity: 0.55, cursor: 'not-allowed' }}>Download coming soon</span>
            <p className="muted small">The app file is being prepared. Meanwhile the whole marketplace works in your phone's browser.</p>
          </>
        )}
      </section>

      <h2 className="st-h2">Why use the app</h2>
      <div className="st-dl-grid">
        {PERKS.map((p) => (
          <div key={p.title} className="st-box st-dl-card"><div className="st-dl-ico">{p.icon}</div><b>{p.title}</b><p>{p.text}</p></div>
        ))}
      </div>

      <h2 className="st-h2">How to install</h2>
      <ol className="st-box st-dl-steps">
        <li>Tap <b>Download the app</b> on your Android phone and wait for the file to finish.</li>
        <li>Open the downloaded file. If the phone asks, allow your browser to <b>install unknown apps</b>, then go back and tap Install.</li>
        <li>Phones may show a safety notice because the app does not come from the Play Store yet. Choose <b>Install anyway</b>.</li>
        <li>If the install says "App not installed", remove any older copy of Ebenoba GH first, then install again.</li>
      </ol>
      <p className="muted small">Only download the app from this page, shopebenoba.com.</p>
    </>
  );
}
