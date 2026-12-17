import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseLRC, parseYRC, linesFromLRC, buildLyrics, activeLineIndex,
  wordProgress, matchTranslations, findInterludes,
} from '../app/lyrics.js';

const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

test('parseLRC handles 2- and 3-digit fractions, multiple tags and blank lines', () => {
  const lines = parseLRC('[ti:Song]\n[00:01.50]one\n[00:02.250]two\n[00:00.00][00:03.00]chorus\n[00:04.00]\n');
  assert.deepEqual(lines.map(l => l.text), ['chorus', 'one', 'two', 'chorus']);
  close(lines[1].time, 1.5); close(lines[2].time, 2.25); close(lines[3].time, 3);
});

test('parseLRC strips inline word tags and only times a line by its leading tags', () => {
  const lines = parseLRC('[00:12.00]<00:12.00>hello <00:12.50>world\n[00:14.00]see [00:20.00] here\n[00:15.00] [00:30.00]chorus');
  assert.deepEqual(lines, [
    { time: 12, text: 'hello world' },
    { time: 14, text: 'see here' },
    { time: 15, text: 'chorus' },
    { time: 30, text: 'chorus' },
  ]);
});

test('parseYRC reads line and word timing in milliseconds and skips metadata', () => {
  const yrc = [
    '{"t":0,"c":[{"tx":"作曲: "},{"tx":"某人"}]}',
    '[16210,3460](16210,670,0)还(16880,410,0)没(17290,500,0)好',
    '[20000,1000](20000,500,0)Hel(20500,500,0)lo ',
  ].join('\n');
  const lines = parseYRC(yrc);
  assert.equal(lines.length, 2);
  assert.equal(lines[0].text, '还没好');
  close(lines[0].time, 16.21); close(lines[0].end, 19.67);
  close(lines[0].words[0].end, lines[0].words[1].time); // durations chain in ms
  assert.equal(lines[1].text, 'Hello');
});

test('LRC lines become one sweep-filled word lasting until the next line (capped)', () => {
  const lines = linesFromLRC([{ time: 1, text: 'a' }, { time: 3, text: 'b' }, { time: 30, text: 'c' }], 8);
  close(lines[0].end, 3); close(lines[1].end, 11); close(lines[2].end, 38);
  assert.deepEqual(lines[0].words, [{ time: 1, end: 3, text: 'a' }]);
});

test('parseYRC keeps word text that contains brackets', () => {
  const [line] = parseYRC('[1000,3000](1000,500,0)Hello (1500,500,0)(oh (2000,500,0)yeah)(2500,500,0) Live (2019)');
  assert.deepEqual(line.words.map(w => w.text), ['Hello ', '(oh ', 'yeah)', ' Live (2019)']);
  assert.equal(line.text, 'Hello (oh yeah) Live (2019)');
  assert.equal(line.words[1].time, 1.5);
});

test('buildLyrics prefers word-timed YRC and falls back to LRC', () => {
  assert.equal(buildLyrics({ lrc: '[00:01.00]x', yrc: '[1000,500](1000,500,0)y' }).wordTimed, true);
  const lrcOnly = buildLyrics({ lrc: '[00:01.00]x', yrc: '' });
  assert.equal(lrcOnly.wordTimed, false);
  assert.equal(lrcOnly.lines[0].text, 'x');
  assert.deepEqual(buildLyrics({}).lines, []);
});

test('activeLineIndex finds the current line by binary search', () => {
  const lines = [1, 2, 5, 9].map(time => ({ time }));
  assert.equal(activeLineIndex(lines, 0.5), -1);
  assert.equal(activeLineIndex(lines, 2), 1);
  assert.equal(activeLineIndex(lines, 8.99), 2);
  assert.equal(activeLineIndex(lines, 100), 3);
  assert.equal(activeLineIndex([], 3), -1);
});

test('wordProgress is 0 before, linear during and 1 after a word', () => {
  const w = { time: 2, end: 3 };
  assert.equal(wordProgress(w, 1), 0);
  close(wordProgress(w, 2.25), 0.25);
  assert.equal(wordProgress(w, 3.5), 1);
  assert.equal(wordProgress({ time: 2, end: 2 }, 2.1), 1);
});

test('translations match the nearest line within tolerance', () => {
  const lines = [{ time: 10 }, { time: 14 }, { time: 20 }];
  const map = matchTranslations(lines, [{ time: 10.3, text: 'A' }, { time: 13.2, text: 'far' }, { time: 20, text: 'C' }]);
  assert.equal(map.get(0), 'A');
  assert.equal(map.has(1), false);
  assert.equal(map.get(2), 'C');
});

test('interludes are found for a long intro and long gaps only', () => {
  const lines = [{ time: 12, end: 15 }, { time: 16, end: 18 }, { time: 30, end: 32 }];
  assert.deepEqual(findInterludes(lines, 5), [
    { after: -1, start: 0, end: 12 },
    { after: 1, start: 18, end: 30 },
  ]);
});

import { countdownAt } from '../app/lyrics.js';

test('count-in: 3-2-1 before the first line after an intro', () => {
  const lines = [{ time: 12, end: 15 }, { time: 15.5, end: 18 }, { time: 30, end: 33 }];
  assert.equal(countdownAt(lines, 8.5), null);                 // too early
  assert.equal(countdownAt(lines, 9.2).n, 3);
  assert.equal(countdownAt(lines, 10.5).n, 2);
  assert.equal(countdownAt(lines, 11.4).n, 1);
  assert.ok(Math.abs(countdownAt(lines, 10.5).progress - 0.5) < 1e-9);
  assert.equal(countdownAt(lines, 12.1), null);                // singing started
});

test('count-in: after a long gap, never between close lines', () => {
  const lines = [{ time: 12, end: 15 }, { time: 15.5, end: 18 }, { time: 30, end: 33 }];
  assert.equal(countdownAt(lines, 14.8), null);                // 0.5 s gap → no count
  assert.equal(countdownAt(lines, 28).n, 2);                   // 12 s gap → counts
  assert.equal(countdownAt([], 1), null);
  assert.equal(countdownAt([{ time: 2, end: 4 }], 0.5), null); // short intro
});

test('count-in can be shorter: three numbers share whatever lead time is given', () => {
  const lines = [{ time: 12, end: 15 }];
  // 1.5 s lead (three beats at 120 BPM): each number lasts 0.5 s
  assert.equal(countdownAt(lines, 10.4, 1.5), null);
  assert.equal(countdownAt(lines, 10.6, 1.5).n, 3);
  assert.equal(countdownAt(lines, 11.1, 1.5).n, 2);
  assert.equal(countdownAt(lines, 11.6, 1.5).n, 1);
});

test('respaceWords restores spaces the word-timed lyrics dropped, and leaves mismatches alone', async () => {
  const { respaceWords, buildLyrics } = await import('../app/lyrics.js');
  const w = t => ({ time: 0, end: 1, text: t });
  const words = [w('You '), w("don't "), w('even '), w('have'), w('to '), w('do '), w('too '), w('much')];
  assert.equal(respaceWords(words, "You don't even have to do too much"), true);
  assert.equal(words.map(x => x.text).join(''), "You don't even have to do too much");
  const syll = [w('May'), w('be '), w('you')];            // one word split in two: no space inside it
  assert.equal(respaceWords(syll, 'Maybe you'), false);
  assert.equal(syll.map(x => x.text).join(''), 'Maybe you');
  const other = [w('abc'), w('def')];
  assert.equal(respaceWords(other, 'something else'), false);
  assert.equal(other[0].text, 'abc');
  const built = buildLyrics({ yrc: "[1000,2000](1000,500,0)I'm(1500,500,0)going (2000,500,0)through", lrc: "[00:01.00]I'm going through" });
  assert.equal(built.lines[0].text, "I'm going through");
});

import { isCreditLine, splitCredits, isPureMusicLyric } from '../app/lyrics.js';

test('LRC blank tags end the line before them, and are not shown as lines', () => {
  const lrc = '[00:04.00]First\n[00:07.50]\n[00:12.00]Second\n[00:20.00]\n[00:30.00]Back';
  const { lines } = buildLyrics({ lrc });
  assert.deepEqual(lines.map(l => l.text), ['First', 'Second', 'Back']);
  close(lines[0].end, 7.5); close(lines[0].words[0].end, 7.5);
  close(lines[1].end, 20);                  // not 12 + 8: the blank at 20 s ends it
  assert.deepEqual(findInterludes(lines, 5), [{ after: 1, start: 20, end: 30 }]);
  // parseLRC still drops blanks unless asked
  assert.equal(parseLRC(lrc).length, 3);
  assert.equal(parseLRC(lrc, { blanks: true }).length, 5);
});

test('credit lines at the start and end are split off; sung lines with colons stay', () => {
  assert.equal(isCreditLine(' 作词 : 周杰伦'), true);
  assert.equal(isCreditLine('编曲：某某'), true);
  assert.equal(isCreditLine('Produced by: Someone'), true);
  assert.equal(isCreditLine('他说：等等我'), false);
  const { lines, credits } = buildLyrics({ lrc: '[00:00.00] 作词 : A\n[00:01.00] 作曲 : B\n[00:04.00]他说：等等我\n[00:08.00]Line two\n[00:40.00]制作人：C' });
  assert.deepEqual(lines.map(l => l.text), ['他说：等等我', 'Line two']);
  assert.deepEqual(credits, ['作词 : A', '作曲 : B', '制作人：C']);
  assert.deepEqual(splitCredits([]).lines, []);
});

test('instrumentals: the "纯音乐，请欣赏" stand-in and the API flag give no lines', () => {
  const r = buildLyrics({ lrc: '[00:00.00]纯音乐，请欣赏\n' });
  assert.equal(r.pure, true); assert.deepEqual(r.lines, []);
  assert.equal(buildLyrics({ lrc: '', pure: true }).pure, true);
  assert.equal(buildLyrics({ lrc: '[00:01.00]a\n[00:02.00]b', pure: true }).pure, false);   // real lines win
  assert.equal(isPureMusicLyric([{ text: '作词 : A' }]), false);
  assert.equal(isPureMusicLyric([{ text: '纯音乐，请欣赏' }, { text: '作曲 : B' }]), true);
});

test('"//" placeholders and credits in the translation are not matched', () => {
  const lines = [{ time: 1 }, { time: 5 }];
  const map = matchTranslations(lines, [{ time: 1, text: '//' }, { time: 5, text: '译' }]);
  assert.equal(map.has(0), false); assert.equal(map.get(1), '译');
});

import { yrcCredits } from '../app/lyrics.js';

test('word-timed lyrics take their credits from the JSON metadata rows', () => {
  const yrc = '{"t":0,"c":[{"tx":"作词: "},{"tx":"某某"}]}\n{"t":1,"c":[{"tx":"随便一句"}]}\n[1000,500](1000,500,0)y';
  assert.deepEqual(yrcCredits(yrc), ['作词: 某某']);
  assert.deepEqual(buildLyrics({ yrc }).credits, ['作词: 某某']);
});

test('a word sung for a while is marked so it can glow (held words come from word timing)', () => {
  const { lines } = buildLyrics({ yrc: '[1000,3000](1000,300,0)a(1300,1500,0)b(2800,200,0)c' });
  assert.deepEqual(lines[0].words.map(w => +(w.end - w.time).toFixed(2)), [0.3, 1.5, 0.2]);
});

test('parseLRC: [offset:] moves every line (positive = sooner), never before 0:00', () => {
  assert.deepEqual(parseLRC('[offset:500]\n[00:10.00]早一点\n[00:00.20]开头').map(l => l.time), [0, 9.5]);
  assert.deepEqual(parseLRC('[offset:-250]\n[00:10.00]晚一点').map(l => l.time), [10.25]);
  assert.deepEqual(parseLRC('[ti:歌名]\n[offset: +1000 ]\n[00:03.00]行').map(l => l.time), [2]);
});
