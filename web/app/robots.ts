import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/server';
// /signin, /cart, /checkout, /orders, /account and /wishlist are NOT blocked here on purpose: Google must be allowed to open them to read their "noindex" tag.
// (A page blocked in robots.txt can still show up in results, without a description, if other sites link to it.)
export default function robots(): MetadataRoute.Robots {
  return { rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/rider', '/login', '/api', '/seller'] }], sitemap: SITE ? `${SITE}/sitemap.xml` : undefined };
}
