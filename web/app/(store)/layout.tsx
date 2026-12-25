import type { ReactNode } from 'react';
import './store.css';
import { StoreShell } from '@/components/StoreShell';
import { serverDb } from '@/lib/server';

export const revalidate = 300;
export const metadata = {
  title: { default: 'Ebenoba GH: online shopping in Ghana', template: '%s | Ebenoba GH' },
  description: 'Shop from trusted sellers across Ghana. Pay with mobile money or card and get it delivered.',
};

export default async function StoreLayout({ children }: { children: ReactNode }) {
  const { data } = await serverDb().from('categories').select('id,name').is('parent_id', null).order('position').limit(14);
  const { data: apk } = await serverDb().from('platform_settings').select('value').eq('key', 'apk_url').maybeSingle();
  const hasApp = typeof apk?.value === 'string' && apk.value.trim() !== '';
  return <StoreShell cats={(data as any) ?? []} hasApp={hasApp}>{children}</StoreShell>;
}
