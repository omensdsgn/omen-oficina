import { register } from 'node:module';
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(s, c, next) {
  if (s === 'cloudflare:workers') return { url: ${JSON.stringify(new URL('./cloudflare-falso.mjs', import.meta.url).href)}, shortCircuit: true };
  return next(s, c);
}`));
