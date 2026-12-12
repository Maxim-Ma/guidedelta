import { mkdtempSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compare } from './compare.js';
import { git } from './git.js';

export function demo() {
  const root = mkdtempSync(join(tmpdir(), 'guidedelta-'));
  try {
    git(root, ['init', '-q', '--template=']);
    const commit = message => {
      git(root, ['-c', 'core.autocrlf=false', 'add', '-f', '.']);
      git(root, ['-c', 'user.name=GuideDelta', '-c', 'user.email=demo@example.invalid',
        '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', message]);
    };
    mkdirSync(join(root, 'docs'));
    writeFileSync(join(root, 'docs/setup.md'), '# Local setup\n');
    writeFileSync(join(root, 'AGENTS.md'), '# Development\n\nRead [local setup](docs/setup.md).\nRun `npm run verify` before sending a PR.\n');
    writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { verify: 'node --test' } }));
    commit('Document local setup and test command');
    renameSync(join(root, 'docs/setup.md'), join(root, 'docs/development.md'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { check: 'node --test' } }));
    commit('Rename setup guide and verification script');
    return compare(root, 'HEAD^', 'HEAD');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
