import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/server';
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/rider', '/login', '/api', '/cart', '/checkout', '/orders', '/account', '/wishlist', '/signin', '/seller'] }], sitemap: SITE ? `${SITE}/sitemap.xml` : undefined };
}
