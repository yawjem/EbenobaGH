import './globals.css';
import type { ReactNode } from 'react';
import { OfflineBanner } from '@/components/OfflineBanner';

export const metadata = { title: 'Ebenoba GH', description: 'Ebenoba GH marketplace' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
      <body>{children}<OfflineBanner /></body>
    </html>
  );
}
