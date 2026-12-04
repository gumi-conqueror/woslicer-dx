import { describe, expect, it } from 'vitest';
import { TapCalibrator } from '../../src/calibration/TapCalibrator';
import { AudioContextDouble } from '../support/web-audio';

function audioFixture() {
  const clock = new AudioContextDouble();
  // Partial Web Audio fixture: it implements exactly the methods exercised by the engine.
  return { context: clock as unknown as AudioContext, clock };
}

describe('calibration audio session', () => {
  it('schedules at project BPM, measures audio-clock latency and disconnects all nodes', () => {
    const fixture = audioFixture();
    const session = new TapCalibrator(fixture.context);
    session.start(120);
    expect(fixture.clock.oscillators[0].start).toHaveBeenCalledWith(0.2);
    expect(fixture.clock.oscillators[1].start).toHaveBeenCalledWith(0.7);
    fixture.clock.currentTime = 0.23;
    session.tap();
    fixture.clock.currentTime = 0.73;
    session.tap();
    const result = session.finish();
    expect(result.matched).toBe(2);
    expect(result.medianMs).toBeCloseTo(30);
    for (const node of fixture.clock.oscillators) {
      expect(node.stop).toHaveBeenCalledTimes(2);
      expect(node.disconnect).toHaveBeenCalled();
      expect(node.onended).toBeNull();
    }
    for (const node of fixture.clock.gains) expect(node.disconnect).toHaveBeenCalled();
    const count = fixture.clock.oscillators.length;
    fixture.clock.currentTime = 10;
    session.ensureScheduled();
    expect(fixture.clock.oscillators).toHaveLength(count);
  });
  it('rejects invalid BPM without leaving an active session', () => {
    const fixture = audioFixture();
    const session = new TapCalibrator(fixture.context);
    expect(() => session.start(0)).toThrow();
    expect(session.elapsedBeats()).toBe(0);
    expect(fixture.clock.oscillators).toHaveLength(0);
  });
});
