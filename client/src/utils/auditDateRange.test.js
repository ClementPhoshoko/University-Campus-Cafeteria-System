import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAuditDateBounds } from './auditDateRange.js';

test('audit date bounds include the selected local calendar days', () => {
  const { from, to } = buildAuditDateBounds('2026-12-08', '2026-12-08');
  const start = new Date(from);
  const end = new Date(to);

  assert.equal(start.getHours(), 0);
  assert.equal(start.getMinutes(), 0);
  assert.equal(end.getHours(), 23);
  assert.equal(end.getMinutes(), 59);
  assert.equal(end.getSeconds(), 59);
  assert.equal(end.getMilliseconds(), 999);
});

test('audit date bounds reject malformed and impossible calendar dates', () => {
  assert.throws(() => buildAuditDateBounds('2026/12/08', ''), RangeError);
  assert.throws(() => buildAuditDateBounds('', '2026-02-30'), RangeError);
});
