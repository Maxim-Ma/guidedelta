import { spawnSync } from 'node:child_process';

export function git(cwd, args, input) {
  const result = spawnSync('git', args, { cwd, input, maxBuffer: 128 * 1024 * 1024 });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.toString().trim() || 'Git command failed');
  return result.stdout;
}

export function resolveCommit(cwd, ref) {
  try {
    return git(cwd, ['rev-parse', '--verify', '--end-of-options', ref + '^{commit}']).toString().trim();
  } catch {
    throw new Error('Cannot resolve commit ' + JSON.stringify(ref) + '. Check the ref and fetch the comparison history.');
  }
}

export function snapshot(cwd, commit) {
  const entries = new Map();
  for (const row of git(cwd, ['ls-tree', '-rtz', '--full-tree', commit]).toString().split('\0')) {
    if (!row) continue;
    const tab = row.indexOf('\t');
    const [mode, , oid] = row.slice(0, tab).split(' ');
    entries.set(row.slice(tab + 1), { mode, oid });
  }
  return entries;
}

// Use Git's byte count so a non-ASCII blob cannot shift the next record.
export function readBlobs(cwd, ids) {
  const unique = [...new Set(ids)];
  const blobs = new Map();
  // Bound each request's output and avoid starting a subprocess for each guide.
  for (let i = 0; i < unique.length; i += 64) {
    const batch = unique.slice(i, i + 64);
    const data = git(cwd, ['cat-file', '--batch'], batch.join('\n') + '\n');
    let offset = 0;
    for (const id of batch) {
      const end = data.indexOf(10, offset);
      const [actual, type, size] = data.toString('ascii', offset, end).split(' ');
      if (actual !== id || type !== 'blob') throw new Error('Cannot read Git blob ' + id);
      offset = end + 1;
      blobs.set(id, data.toString('utf8', offset, offset + Number(size)));
      offset += Number(size) + 1;
    }
  }
  return blobs;
}

export function renames(cwd, base, head) {
  const fields = git(cwd, ['diff', '--no-relative', '--no-ext-diff', '--no-textconv', '--find-renames',
    '--diff-filter=R', '--name-status', '-z', base, head, '--']).toString().split('\0');
  const moves = new Map();
  for (let i = 0; i + 2 < fields.length; i += 3) moves.set(fields[i + 1], fields[i + 2]);
  return moves;
}
