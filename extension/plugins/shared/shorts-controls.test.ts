import { describe, expect, it } from 'vitest';
import { endStep } from './shorts-controls';

describe('endStep', () => {
  it('triggers once near the end when not looping', () => {
    expect(endStep({ time: 14.9, duration: 15, armed: true, action: 'pause' })).toBe('trigger');
    expect(endStep({ time: 14.9, duration: 15, armed: false, action: 'pause' })).toBe('none');
  });

  it('never triggers in loop mode or mid-video', () => {
    expect(endStep({ time: 14.9, duration: 15, armed: true, action: 'loop' })).toBe('none');
    expect(endStep({ time: 5, duration: 15, armed: true, action: 'next' })).toBe('none');
  });

  it('re-arms after the video moves away from the end', () => {
    expect(endStep({ time: 1, duration: 15, armed: false, action: 'pause' })).toBe('arm');
  });

  it('ignores unknown durations', () => {
    expect(endStep({ time: 0, duration: NaN, armed: true, action: 'pause' })).toBe('none');
  });
});
