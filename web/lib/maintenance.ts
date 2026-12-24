'use client';
import { useEffect, useState } from 'react';
import { supabase } from './supabase';

// Reads the maintenance switch (Admin → Settings). Shoppers can still browse; only checkout is paused.
export function useMaintenance() {
  const [m, setM] = useState<{ on: boolean; message: string }>({ on: false, message: '' });
  useEffect(() => {
    supabase.from('platform_settings').select('key,value').in('key', ['maintenance_mode', 'maintenance_message']).then(({ data }) => {
      const v = Object.fromEntries((data ?? []).map((r: any) => [r.key, r.value]));
      setM({ on: v.maintenance_mode === true, message: typeof v.maintenance_message === 'string' ? v.maintenance_message : '' });
    });
  }, []);
  return m;
}

export const MAINTENANCE_FALLBACK = 'Checkout is paused for a short while because maintenance is underway. You can keep browsing and chatting with Ebo.';
