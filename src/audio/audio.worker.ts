import { createAudioProcessor, type AudioRequest } from './audio-jobs';

const process = createAudioProcessor((message) => self.postMessage(message));
// Queue requests: a decode must finish before dependent analysis or rendering.
let queue = Promise.resolve();
self.onmessage = (event: MessageEvent<AudioRequest>): void => {
  queue = queue.then(async () => {
    const reply = await process(event.data);
    // The worker keeps its PCM for later slices, so the page gets a copy of the samples.
    // Data only the page uses is moved, not copied.
    if (reply.kind === 'slice') self.postMessage(reply, { transfer: [reply.bytes.buffer] });
    else if (reply.kind === 'decoded')
      self.postMessage(reply, {
        transfer: reply.peaks.levels.map((level) => level.minMax.buffer),
      });
    else self.postMessage(reply);
  });
};
