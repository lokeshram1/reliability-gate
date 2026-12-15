import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePolicy } from '../scripts/release-gate.mjs';

test('release policy approves a score above the threshold', () => {
  const result = evaluatePolicy({score:94,criticalFailures:0},{version:'v1.3',score:94.6});
  assert.equal(result.blocked,false);
  assert.equal(result.reasons.length,0);
});

test('release policy blocks a score below the minimum', () => {
  const result = evaluatePolicy({score:48,criticalFailures:0},{version:'v1.3',score:94.6});
  assert.equal(result.blocked,true);
  assert.match(result.reasons.join(' '),/below/);
});

test('release policy blocks a regression beyond the allowed limit', () => {
  const result = evaluatePolicy({score:89,criticalFailures:0},{version:'v1.3',score:94.6},{minScore:80,maxRegression:5});
  assert.equal(result.blocked,true);
  assert.match(result.reasons.join(' '),/dropped/);
});
