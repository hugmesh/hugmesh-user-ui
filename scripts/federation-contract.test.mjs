// Contract tests for this remote's native-federation surface (issue #26).
//
// The hugmesh.net host loads this remote with
//   loadRemoteModule({ remoteName: 'user', exposedModule: './routes' })   -> USER_ROUTES
//   loadRemoteModule({ remoteName: 'user', exposedModule: './profile' })  -> ProfileComponent
// so the remote name, the two exposed keys and the shape of the built
// remoteEntry.json are the contract the host depends on. Once the host moves to
// runtime-managed (DB-hosted) federation they become the contract that the
// served manifest points at. A rename breaks the host silently, so these tests
// assert them.
//
// Runs on Node (not Karma): it reads files on disk and the native-federation
// config, which a browser test cannot do. Needs `npm ci` first.
//
//   node --test scripts/federation-contract.test.mjs
//       config checks; the remoteEntry.json checks run only if a build exists
//   REMOTE_ENTRY_REQUIRED=1 node --test scripts/federation-contract.test.mjs
//       after `npm run build`: a missing dist/user/browser/remoteEntry.json fails
//
// REMOTE_ENTRY (optional) points at another remoteEntry.json.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

const REMOTE_NAME = 'user';
// key -> [source file, symbol the host imports from it]
const EXPOSES = {
  './routes': ['./src/app/user.routes.ts', /export\s+const\s+USER_ROUTES\b/],
  './profile': ['./src/app/profile.component.ts', /export\s+class\s+ProfileComponent\b/],
};

const config = require(join(root, 'federation.config.js'));

test(`remote name is "${REMOTE_NAME}"`, () => {
  assert.equal(config.name, REMOTE_NAME);
});

test('exposes ./routes and ./profile', () => {
  const keys = Object.keys(config.exposes ?? {});
  for (const key of Object.keys(EXPOSES)) {
    assert.ok(keys.includes(key), `exposes is missing ${key} (has: ${keys.join(', ') || 'none'})`);
  }
});

for (const [key, [file, symbol]] of Object.entries(EXPOSES)) {
  test(`${key} points at ${file}, which exports what the host imports`, () => {
    const entry = config.exposes[key];
    const target = typeof entry === 'string' ? entry : entry?.file;
    assert.equal(target, file);
    const abs = join(root, file);
    assert.ok(existsSync(abs), `${file} does not exist`);
    assert.match(readFileSync(abs, 'utf8'), symbol, `${file} no longer has ${symbol}`);
  });
}

const remoteEntryPath = process.env.REMOTE_ENTRY
  ? resolve(process.env.REMOTE_ENTRY)
  : join(root, 'dist', REMOTE_NAME, 'browser', 'remoteEntry.json');
const required = process.env.REMOTE_ENTRY_REQUIRED === '1';
const built = existsSync(remoteEntryPath);

test(
  'built remoteEntry.json names the remote and lists both exposes',
  { skip: !built && !required ? `no build at ${remoteEntryPath} (run npm run build)` : false },
  () => {
    assert.ok(built, `${remoteEntryPath} does not exist; run npm run build first`);
    const entry = JSON.parse(readFileSync(remoteEntryPath, 'utf8'));
    assert.equal(entry.name, REMOTE_NAME);
    assert.ok(Array.isArray(entry.exposes), 'remoteEntry.json has no exposes array');
    assert.ok(Array.isArray(entry.shared), 'remoteEntry.json has no shared array');
    const dir = dirname(remoteEntryPath);
    for (const key of Object.keys(EXPOSES)) {
      const hit = entry.exposes.find((e) => e.key === key);
      assert.ok(hit, `remoteEntry.json does not list ${key}`);
      assert.equal(typeof hit.outFileName, 'string', `${key} has no outFileName`);
      assert.ok(existsSync(join(dir, hit.outFileName)), `${key}'s ${hit.outFileName} is not in the build`);
    }
  },
);
