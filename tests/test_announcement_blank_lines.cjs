const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
// Announcement rendering moved to its own Presenter module on 2026-12-06.
const source = ['../mindex.presenter.js','../mindex.presenter-announcement.js'].map(file => fs.readFileSync(path.join(__dirname, file), 'utf8')).join('\n');
const context = {presenterCircledNumber: n => ['①','②','③'][n],
  presenterLiturgicalBodyLines: () => [], presenterLineCharEstimate: s => s.length,
  escapeAttr: String, escapeHtml: String, escapePresenterSlideLine: String};
context.window={};
vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(__dirname, '../mindex.inline-text.js'),'utf8'),context);
for (const name of ['presenterAnnouncementItems','presenterAnnouncementBodyText','presenterAnnouncementRegions','renderPresenterAnnouncementItems','renderPresenterLiturgicalBodySlide','serializePresenterAnnouncementItems']) {
  const start = source.indexOf(`function ${name}(`);
  assert.ok(start >= 0);
  vm.runInContext(source.slice(start, source.indexOf('\n}\n', start) + 2), context);
}
const appSource=fs.readFileSync(path.join(__dirname,'../app.js'),'utf8');
const normalizeStart=appSource.indexOf('function normalizeAnnouncementRegions(');
vm.runInContext(appSource.slice(normalizeStart,appSource.indexOf('\n}\n',normalizeStart)+2),context);
const input = '1. First\r\n\r\nDetails\r\n\r\n\r\n2. Second';
const items = context.presenterAnnouncementItems(input);
assert.deepEqual(JSON.parse(JSON.stringify(items)), [
  {marker:'①',lines:['First','','Details','','']},
  {marker:'②',lines:['Second']},
]);
const body = context.presenterAnnouncementBodyText(input);
assert.equal(body, '① First\n\nDetails\n\n\n② Second');
assert.deepEqual(context.presenterAnnouncementItems(body), items);
assert.equal(context.presenterAnnouncementItems(' \n\n ').length, 0);
assert.equal(context.presenterAnnouncementBodyText('Plain\n\nMore'), 'Plain\n\nMore');
const html = context.renderPresenterLiturgicalBodySlide({title:'Notice',announcementItems:items});
assert.equal((html.match(/<br>/g) || []).length, 3);
const spaced = '  Welcome   everyone\n\n  Details    here\n1.   First  item\n    More  details';
const spacedBody = context.presenterAnnouncementBodyText(spaced);
assert.equal(spacedBody, '  Welcome   everyone\n\n  Details    here\n①   First  item\n    More  details');
assert.equal(context.presenterAnnouncementBodyText(spacedBody), spacedBody);
const spacedHtml = context.renderPresenterLiturgicalBodySlide({title:'Notice',announcementItems:context.presenterAnnouncementItems(spaced)});
assert.ok(spacedHtml.includes('>  Welcome   everyone</span>'));
assert.ok(spacedHtml.includes('>    More  details</span>'));
console.log('PASS announcement blank lines: CRLF, numbered/plain, repeated parsing, empty input, rendered spacers');
