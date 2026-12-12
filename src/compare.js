import path from 'node:path/posix';
import { git, readBlobs, renames, resolveCommit, snapshot } from './git.js';
import { isGuide, manifestFor, references, targetPath } from './guides.js';

function loadGuides(cwd, tree, names) {
  const guides = new Map();
  const ids = names.map(name => tree.get(name)?.oid);
  const contents = readBlobs(cwd, ids.filter(Boolean));
  const manifests = new Map();
  for (const name of names) {
    const entry = tree.get(name);
    if (!entry?.mode.startsWith('100')) continue;
    const refs = references(contents.get(entry.oid));
    const manifest = refs.some(ref => ref.kind === 'script') ? manifestFor(tree, name) : null;
    if (manifest && tree.get(manifest).mode.startsWith('100')) {
      manifests.set(manifest, tree.get(manifest).oid);
    }
    guides.set(name, { refs, manifest });
  }
  const packageContents = readBlobs(cwd, manifests.values());
  const scripts = new Map();
  for (const [file, id] of manifests) {
    try {
      const value = JSON.parse(packageContents.get(id).replace(/^\uFEFF/, '')).scripts;
      scripts.set(file, new Map(Object.entries(value ?? {}).filter(([, command]) => typeof command === 'string')));
    } catch {
      throw new Error('Cannot read package scripts from ' + file + ' (invalid package.json)');
    }
  }
  for (const guide of guides.values()) guide.scripts = scripts.get(guide.manifest) ?? new Map();
  return guides;
}

function probe(tree, guide, file, ref) {
  if (ref.kind === 'link') {
    const target = targetPath(file, ref.value);
    return { ok: target === '.' || tree.has(target), target };
  }
  return { ok: guide.scripts.has(ref.value), target: guide.manifest, command: guide.scripts.get(ref.value) };
}

function replacement(ref, file, previous, headTree, moves, guide) {
  if (ref.kind === 'script') {
    const matches = [...guide.scripts].filter(([, command]) => command === previous.command);
    return matches.length === 1 ? ref.tool + ' run ' + matches[0][0] : null;
  }
  const dest = moves.get(previous.target) ?? previous.target;
  if (!headTree.has(dest)) return null;
  const relative = ref.value.startsWith('/') ? '/' + dest : path.relative(path.dirname(file), dest) || '.';
  return relative.split('/').map(piece => encodeURIComponent(piece).replace(/[()]/g, c => '%' + c.charCodeAt(0).toString(16))).join('/') + ref.suffix;
}

export function compare(cwd, baseRef, headRef) {
  const requestedBase = resolveCommit(cwd, baseRef);
  const head = resolveCommit(cwd, headRef);
  const base = git(cwd, ['merge-base', requestedBase, head]).toString().trim();
  const before = snapshot(cwd, base);
  const after = snapshot(cwd, head);
  const moves = renames(cwd, base, head);
  const previousName = new Map([...moves].map(([old, current]) => [current, old]));
  const names = [...after.keys()].filter(name => isGuide(name) && after.get(name).mode.startsWith('100'));
  const oldNames = names.map(name => previousName.get(name) ?? name)
    .filter(name => isGuide(name) && before.get(name)?.mode.startsWith('100'));
  const oldGuides = loadGuides(cwd, before, oldNames);
  const newGuides = loadGuides(cwd, after, names);
  const findings = [];
  for (const [file, guide] of newGuides) {
    const oldFile = previousName.get(file) ?? file;
    const oldGuide = oldGuides.get(oldFile);
    const history = new Map();
    for (const ref of oldGuide?.refs ?? []) {
      const key = ref.kind + ':' + ref.value;
      const record = history.get(key) ?? { count: 0, ...probe(before, oldGuide, oldFile, ref) };
      record.count++;
      history.set(key, record);
    }
    for (const ref of guide.refs) {
      const now = probe(after, guide, file, ref);
      if (now.ok) continue;
      const prior = history.get(ref.kind + ':' + ref.value);
      const existed = prior && prior.count > 0;
      if (existed) prior.count--;
      if (existed && !prior.ok) continue;
      findings.push({
        file, line: ref.line, kind: ref.kind, change: existed ? 'regressed' : 'introduced',
        reference: ref.kind === 'script' ? ref.tool + ' run ' + ref.value : ref.value + ref.suffix,
        target: now.target,
        suggestion: existed ? replacement(ref, file, prior, after, moves, guide) : null
      });
    }
  }
  return { base, head, guides: names.length, findings };
}
