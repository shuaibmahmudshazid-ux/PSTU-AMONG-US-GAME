// Lets Node read `import data from './map.json'` the way Vite does.
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, ctx, next) {
  const r = next(s, ctx);
  return s.startsWith('.') && s.endsWith('.json') ? { ...r, importAttributes: { type: 'json' } } : r;
} });
