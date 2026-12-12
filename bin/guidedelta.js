#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { compare } from '../src/compare.js';
import { demo } from '../src/demo.js';

const help = `GuideDelta · Find the guide references a Git change breaks.

  guidedelta --base main [--head HEAD] [--format text|json|github]
  guidedelta --demo

The default comparison is HEAD^ to HEAD. Branch comparisons start at the
merge base. Run in the target repository. Only committed content is read.
Exit codes: 0 clean or successful demo, 1 findings, 2 input or Git error.`;

function clean(value) {
  return value.replace(/[\x00-\x1f\x7f-\x9f]/g, char => '\\x' + char.charCodeAt(0).toString(16).padStart(2, '0'));
}

function escapeAction(value) {
  return clean(value).replaceAll('%', '%25').replaceAll(':', '%3A').replaceAll(',', '%2C');
}

function print(report, format) {
  if (format === 'json') return console.log(JSON.stringify(report, null, 2));
  for (const item of report.findings) {
    const scope = item.kind === 'script' ? ' (' + (item.target ?? 'no package.json') + ')' : '';
    const msg = clean(item.change + ' ' + item.kind + '  ' + item.reference + scope);
    const suggestion = item.suggestion ? 'Try ' + clean(item.suggestion) : '';
    if (format === 'github') {
      console.log('::error file=' + escapeAction(item.file) + ',line=' + item.line + ',title=GuideDelta::' +
        (msg + (suggestion ? '. ' + suggestion : '')).replaceAll('%', '%25'));
    } else {
      console.log(clean(item.file) + ':' + item.line + '  ' + msg);
      if (suggestion) console.log('  → ' + suggestion);
    }
  }
  console.log(report.findings.length + (report.findings.length === 1 ? ' finding' : ' findings') +
    ' across ' + report.guides + (report.guides === 1 ? ' guide.' : ' guides.'));
}

try {
  const { values } = parseArgs({ options: {
    base: { type: 'string', default: 'HEAD^' }, head: { type: 'string', default: 'HEAD' },
    format: { type: 'string', default: 'text' }, help: { type: 'boolean', short: 'h' },
    demo: { type: 'boolean' }
  } });
  if (values.help) console.log(help);
  else {
    if (!['text', 'json', 'github'].includes(values.format)) throw new Error('Unknown format. Choose text, json or github.');
    const report = values.demo ? demo() : compare(process.cwd(), values.base, values.head);
    print(report, values.format);
    process.exitCode = !values.demo && report.findings.length ? 1 : 0;
  }
} catch (error) {
  console.error('guidedelta: ' + clean(error.message));
  process.exitCode = 2;
}
