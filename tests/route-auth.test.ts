import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

// Routes that check something other than the app login. A new route must either require login or be listed here.
const OWN_CHECK = ['app/api/runner/callback/route.ts', 'app/api/cli/route.ts'];

const routes = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? routes(join(dir, e.name)) : e.name === 'route.ts' ? [join(dir, e.name)] : []));

test('every API route checks who is calling', () => {
  const open = routes('app/api').filter((f) => !OWN_CHECK.includes(f) && !/requireAuth|isAuthed|verifySession|authenticate|verifyRunner|checkRunner|Bearer|CRON|timingSafe/.test(readFileSync(f, 'utf8')));
  assert.deepEqual(open, []);
});
