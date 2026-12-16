/** Length of one click in seconds. */
const CLICK_SECONDS = 0.06;

interface Voice {
  node: OscillatorNode;
  gain: GainNode;
  time: number;
}

/**
 * The clicks of tap calibration, at exact times of the audio clock. A click on the start of a
 * measure is higher. The clicks do not go through the master volume, so that they stay audible
 * while the audio is muted.
 */
export function createClickTrack(context: AudioContext) {
  const voices = new Set<Voice>();
  function release(voice: Voice): void {
    voice.node.onended = null;
    try {
      voice.node.stop();
    } catch {
      /* An ended click needs only disconnection. */
    }
    voice.node.disconnect();
    voice.gain.disconnect();
    voices.delete(voice);
  }
  return {
    /** Plays one click at a time of the audio clock. */
    play(time: number, accent: boolean): void {
      const node = context.createOscillator();
      const gain = context.createGain();
      node.type = 'square';
      node.frequency.value = accent ? 1760 : 1320;
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.exponentialRampToValueAtTime(0.45, time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05);
      node.connect(gain);
      gain.connect(context.destination);
      const voice = { node, gain, time };
      voices.add(voice);
      node.onended = () => release(voice);
      node.start(time);
      node.stop(time + CLICK_SECONDS);
    },
    /** Removes the clicks that have not started; a click that sounds ends normally. */
    cancel(): void {
      for (const voice of [...voices]) if (voice.time > context.currentTime) release(voice);
    },
    dispose(): void {
      for (const voice of [...voices]) release(voice);
    },
  };
}
