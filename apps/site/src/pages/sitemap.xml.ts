import { content, ofKind } from '../config/client';
import { abs } from '../lib/utils';
export function GET() {
  const urls = ['/', '/a-propos/', '/contact/', '/cgv/', '/confidentialite/'];
  if (ofKind('service').length) urls.push('/services/');
  if (ofKind('solution').length) urls.push('/solutions/');
  if (ofKind('project').length) urls.push('/realisations/');
  if (content.faqs.length) urls.push('/faq/');
  const body = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map((u) => `<url><loc>${abs(u)}</loc></url>`).join('')}</urlset>`;
  return new Response(body, { headers: { 'Content-Type': 'application/xml' } });
}
