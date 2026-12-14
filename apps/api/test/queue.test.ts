import { describe, expect, it } from 'vitest';
import { backoffMs } from '../src/queue/queue';

describe('backoff', () => {
  it('stays inside the equal-jitter window and under the cap', () => {
    expect(backoffMs(1, 5000, 600_000, () => 0)).toBe(2500);
    expect(backoffMs(1, 5000, 600_000, () => 1)).toBe(5000);
    expect(backoffMs(4, 5000, 600_000, () => 1)).toBe(40_000);
    expect(backoffMs(30, 5000, 600_000, () => 1)).toBe(600_000);
  });
});
