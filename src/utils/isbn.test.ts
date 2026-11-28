import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanIsbn,
  detectScript,
  isRtlBook,
  isValidIsbn10,
  isValidIsbn13,
  isbn10ToIsbn13,
  isbn13ToIsbn10,
  validateIsbn,
} from './isbn';

test('ISBN-10 validation and conversion to ISBN-13', () => {
  assert.equal(isValidIsbn10('0-14-143951-3'), true);
  assert.equal(isValidIsbn10('0-8044-2957-X'), true);
  assert.equal(isValidIsbn10('0-14-143951-4'), false);
  assert.equal(isbn10ToIsbn13('0-14-143951-3'), '9780141439518');
});

test('ISBN-13 validation and conversion to ISBN-10', () => {
  assert.equal(isValidIsbn13('978-4-10-101001-4'), true);
  assert.equal(isValidIsbn13('979-10-323-0569-0'), true);
  assert.equal(isValidIsbn13('978-0-14-143951-0'), false);
  assert.equal(isbn13ToIsbn10('9780141439518'), '0141439513');
  assert.equal(isbn13ToIsbn10('9791032305690'), null);
});

test('validateIsbn handles prefixes, hyphens, and clear errors', () => {
  assert.equal(cleanIsbn('ISBN-13: 978-2-07-036002-4'), '9782070360024');
  const ok = validateIsbn('4-10-101001-3');
  assert.equal(ok.valid, true);
  assert.equal(ok.isbn13, '9784101010014');

  const bad = validateIsbn('9780141439510');
  assert.equal(bad.valid, false);
  assert.match(bad.error || '', /Invalid ISBN-13/);
});

test('script detection and RTL heuristics across scripts', () => {
  assert.equal(detectScript('こころ'), 'Jpan');
  assert.equal(detectScript('أولاد حارتنا'), 'Arab');
  assert.equal(detectScript('עברית'), 'Hebr');
  assert.equal(detectScript('गोदान'), 'Deva');
  assert.equal(detectScript('Мастер и Маргарита'), 'Cyrl');
  assert.equal(detectScript("L'Étranger"), 'Latn');

  assert.equal(isRtlBook({ language: 'ar' }), true);
  assert.equal(isRtlBook({ language: 'he' }), true);
  assert.equal(isRtlBook({ text: 'أولاد حارتنا' }), true);
  assert.equal(isRtlBook({ language: 'ja', text: 'こころ' }), false);
});
