'use client';
import { useEffect } from 'react';
import { track } from '@/lib/track';
export function SearchTracker({ q }: { q: string }) { useEffect(() => { track({ event_type: 'search', search_query: q }); }, [q]); return null; }
