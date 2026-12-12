import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { git } from '../src/git.js';
import { compare } from '../src/compare.js';
import { references } from '../src/guides.js';
import { demo } from '../src/demo.js';

const cli = fileURLToPath(new URL('../bin/guidedelta.js', import.meta.url));

function repo(t) {
  const root = mkdtempSync(join(tmpdir(), 'guidedelta-test-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  git(root, ['init', '-q', '-b', 'main', '--template=']);
  for (const [key, value] of Object.entries({ 'user.name': 'Fixture', 'user.email': 'fixture@example.invalid',
    'commit.gpgsign': 'false', 'core.hooksPath': '/dev/null' })) git(root, ['config', key, value]);
  return {
    root,
    put(name, value) {
      const full = join(root, name);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, value);
    },
    commit() {
      git(root, ['add', '-f', '.']);
      git(root, ['commit', '-qm', 'fixture', '--allow-empty']);
    },
    scan() { return compare(root, 'HEAD^', 'HEAD').findings; },
    run(...args) { return spawnSync(process.execPath, [cli, ...args], { cwd: root, encoding: 'utf8' }); }
  };
}

test('demo recovers the exact file and command replacements', () => {
  assert.deepEqual(demo().findings.map(f => [f.line, f.change, f.suggestion]), [
    [3, 'regressed', 'docs/development.md'], [4, 'regressed', 'npm run check']
  ]);
});

test('only additional instances of old debt surface', t => {
  const r = repo(t);
  r.put('README.md', '[old](missing.md)'); r.commit();
  r.put('README.md', 'Title\n[old](missing.md)\n[copy](missing.md)\n[new](new.md)'); r.commit();
  assert.deepEqual(r.scan().map(f => [f.line, f.change]), [[3, 'introduced'], [4, 'introduced']]);
});

test('a moved guide receives a path relative to its new directory', t => {
  const r = repo(t);
  r.put('guide/AGENTS.md', '[API](api.md#usage)');
  r.put('guide/api.md', 'API'); r.commit();
  renameSync(join(r.root, 'guide/AGENTS.md'), join(r.root, 'AGENTS.md')); r.commit();
  assert.equal(r.scan()[0].suggestion, 'guide/api.md#usage');
});

test('script lookup uses the closest package and refuses ambiguous replacements', t => {
  const r = repo(t);
  r.put('package.json', '{"scripts":{"check":"root"}}');
  r.put('pkg/README.md', '`pnpm run check`');
  r.put('pkg/package.json', '{"scripts":{"check":"vitest"}}'); r.commit();
  r.put('pkg/package.json', '{"scripts":{"test":"vitest","verify":"vitest"}}'); r.commit();
  assert.deepEqual(r.scan().map(f => [f.target, f.suggestion]), [['pkg/package.json', null]]);
});

test('scene is read from commits even with a dirty working tree', t => {
  const r = repo(t);
  r.put('README.md', '[file](x.md)'); r.put('x.md', 'x'); r.commit();
  rmSync(join(r.root, 'x.md')); r.commit();
  r.put('x.md', 'only in worktree');
  assert.equal(r.scan()[0].change, 'regressed');
  assert.equal(r.run('--format', 'json').status, 1);
});

test('compares from merge base when the target branch advances', t => {
  const r = repo(t);
  r.put('AGENTS.md', 'Guide'); r.commit();
  git(r.root, ['branch', 'feature']);
  r.put('AGENTS.md', '[broken](gone.md)'); r.commit();
  git(r.root, ['checkout', '-q', 'feature']);
  r.put('feature.txt', 'distinct branch content');
  r.put('AGENTS.md', '[broken](gone.md)'); r.commit();
  assert.equal(compare(r.root, 'main', 'feature').findings[0].change, 'introduced');
});

test('parses only literal commands, shell-only blocks, and local Markdown destinations', () => {
  const text = [
    '`[example](missing)` <!-- [no](x)', 'ignore [hidden](file) --> [yes](a%20b.md#anchor)',
    '```bash', 'cd child', 'npm run wrong-directory', '```',
    '~~~sh', '$ yarn run test', '# explanatory comment', 'bun run check', '~~~',
    '[URL](https://example.org) [anchor](#top) [asset](<logo 2.png> "Logo")',
    '\\[literal](skip) `npm run check && exit`', '    [example](skip)'
  ].join('\n');
  assert.deepEqual(references(text).map(x => [x.line, x.value]), [
    [2, 'a b.md'], [8, 'test'], [10, 'check'], [12, 'logo 2.png']
  ]);
});

test('directories, UTF-8 paths and root-relative resources resolve', t => {
  const r = repo(t);
  r.put('docs/说明.md', 'OK'); r.commit();
  r.put('nested/README.zh-CN.md', '[目录](/docs/) [文档](../docs/%E8%AF%B4%E6%98%8E.md)'); r.commit();
  assert.deepEqual(r.scan(), []);
});

test('CLI emits parseable JSON, GitHub annotations and distinct error codes', t => {
  const r = repo(t);
  r.put('README.md', '# Demo'); r.commit();
  r.put('a,b/README.md', '[missing](no.md)'); r.commit();
  assert.equal(JSON.parse(r.run('--format', 'json').stdout).findings.length, 1);
  assert.match(r.run('--format', 'github').stdout, /::error file=a%2Cb\/README.md,line=1/);
  assert.equal(r.run('--base', 'HEAD').status, 0);
  assert.equal(r.run('--base', 'does-not-exist').status, 2);
  assert.equal(r.run('--format', 'bad').status, 2);
  assert.equal(r.run('--demo').status, 0);
});

test('invalid manifests produce a diagnostic for the exact file', t => {
  const r = repo(t);
  r.put('AGENTS.md', 'Guide'); r.commit();
  r.put('AGENTS.md', '`npm run test`'); r.put('package.json', '{'); r.commit();
  const result = r.run();
  assert.equal(result.status, 2);
  assert.match(result.stderr, /invalid package.json/);
});
