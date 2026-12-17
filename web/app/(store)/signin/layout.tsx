import type { ReactNode } from 'react';
// The sign-in page is for people, not for search results: Google may visit it but must not list it.
export const metadata = { title: 'Sign in', robots: { index: false, follow: true } };
export default function SignInLayout({ children }: { children: ReactNode }) { return children; }
