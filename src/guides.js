import path from 'node:path/posix';

export function isGuide(file) {
  return /^(?:AGENTS(?:\.override)?|CLAUDE|GEMINI|README(?:\.[a-z]{2}(?:-[a-z]{2})?)?)\.md$/i.test(path.basename(file))
    || file === '.github/copilot-instructions.md';
}

function scriptRef(command, line) {
  const match = /^(npm|pnpm|yarn|bun) run ([\w@./:-]+)$/.exec(command.trim());
  return match ? { kind: 'script', value: match[2], tool: match[1], line } : null;
}

export function references(markdown) {
  const refs = [];
  let fence = null;
  let comment = false;
  const lines = markdown.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence.marker[0] && marker[1].length >= fence.marker.length && !marker[2].trim()) {
        if (fence.simple) refs.push(...fence.refs);
        fence = null;
      } else if (fence.simple && line.trim() && !line.trim().startsWith('#')) {
        const ref = scriptRef(line.trim().replace(/^\$ /, ''), index + 1);
        if (ref) fence.refs.push(ref);
        else fence.simple = false;
      }
      continue;
    }
    if (!comment && marker) {
      fence = { marker: marker[1], simple: /^(sh|bash|shell|console)$/.test(marker[2].trim()), refs: [] };
      continue;
    }
    if (/^(?: {4}|\t)/.test(line)) continue;

    // Match tokens in source order. Inline examples and HTML comments consume their text.
    const tokens = /<!--|-->|(\\.)|(`+)(.*?)\2(?!`)|!?\[(?:\\.|[^\]\\])*\]\(\s*(?:<([^>]+)>|((?:[^\s()\\]|\\.|\([^()\s]*\))+))(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g;
    if (comment) {
      const close = line.indexOf('-->');
      if (close < 0) continue;
      tokens.lastIndex = close + 3;
      comment = false;
    }
    for (let match; (match = tokens.exec(line));) {
      if (match[0] === '<!--') {
        const close = line.indexOf('-->', tokens.lastIndex);
        if (close < 0) { comment = true; break; }
        tokens.lastIndex = close + 3;
      } else if (match[2]) {
        const ref = scriptRef(match[3], index + 1);
        if (ref) refs.push(ref);
      } else if (match[4] || match[5]) {
        const raw = (match[4] ?? match[5]).replace(/\\([()])/g, '$1');
        if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#|\?)/i.test(raw)) continue;
        const pathname = raw.split(/[?#]/, 1)[0];
        try {
          refs.push({ kind: 'link', value: decodeURIComponent(pathname), suffix: raw.slice(pathname.length), line: index + 1 });
        } catch { /* Malformed URLs are outside the local-path check. */ }
      }
    }
  }
  return refs;
}

export function targetPath(file, value) {
  return path.normalize(value.startsWith('/') ? value.slice(1) : path.join(path.dirname(file), value)).replace(/\/$/, '') || '.';
}

export function manifestFor(tree, file) {
  let dir = path.dirname(file);
  while (true) {
    const name = path.join(dir, 'package.json');
    if (tree.has(name)) return name;
    if (dir === '.') return null;
    dir = path.dirname(dir);
  }
}
