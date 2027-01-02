// The in-app manual and its Markdown handoff share one content source.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const sandbox = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(root, 'mindex.manuals.js'), 'utf8'), sandbox);
for (const manual of sandbox.window.MINDEX_MANUALS) {
const lines = [`# ${manual.title}`, '', manual.summary, '', ...(manual.notice ? [`> ${manual.notice}`, ''] : [])];
let category;
for (const section of manual.sections) {
  if (category !== section.category) {
    category = section.category;
    lines.push(`## ${category}`, '');
  }
  lines.push(`### ${section.title}`, '');
  if (section.released) lines.push(section.released.replaceAll('-', '.'), '');
  if (section.layout === 'schedule') {
    for (const group of section.groups) {
      lines.push(`#### ${group.title}`, '', '| 항목 | 내용 |', '| --- | --- |');
      for (const [label, value] of group.rows) lines.push(`| ${label} | ${value} |`);
      lines.push('');
    }
  } else if (section.layout === 'camera') {
    for (const camera of section.cameras) {
      lines.push(`#### ${camera.title}`, '');
      for (const [position, label] of camera.positions) lines.push(`- ${position}: ${label}`);
      lines.push('');
    }
  } else if (section.steps) {
    section.steps.forEach((step, i) => {
      lines.push(`${i+1}. ${typeof step === 'string' ? step : step.title}`);
      for (const item of step.items || []) lines.push(`   - ${item}`);
    });
    lines.push('');
  }
  for (const item of section.items || []) lines.push(`- ${item}`);
  if (section.items?.length) lines.push('');
  if (section.note) lines.push(`> ${section.note}`, '');
}
if (manual.sources?.length) {
  lines.push('## 원본 Notion', '', `정리 기준 ${manual.reviewedAt}`, '');
  for (const source of manual.sources) lines.push(`- [${source.title}](${source.url})`);
  lines.push('');
}
const output = lines.join('\n');
const target = path.join(root, `docs/manuals/${manual.id}.md`);
if (process.argv.includes('--check')) {
  if (fs.readFileSync(target, 'utf8') !== output) throw Error('Manual docs are stale: run node tools/build_manual_docs.cjs');
  console.log('PASS in-app manual and Markdown share the same content');
} else fs.writeFileSync(target, output);
}
