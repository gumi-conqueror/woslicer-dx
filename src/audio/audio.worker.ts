import { createAudioProcessor, type AudioRequest } from './audio-jobs';

const process = createAudioProcessor((message) => self.postMessage(message));
// Queue requests: a decode must finish before dependent analysis or rendering.
let queue = Promise.resolve();
self.onmessage = (event: MessageEvent<AudioRequest>): void => {
  queue = queue.then(async () => {
    const reply = await process(event.data);
    // The worker keeps its PCM for later slices. Data that only the page uses, such as the
    // page's copy of the samples, is moved, not copied.
    if (reply.kind === 'slice') self.postMessage(reply, { transfer: [reply.bytes.buffer] });
    else if (reply.kind === 'preview')
      self.postMessage(reply, { transfer: reply.slice.channels.map((channel) => channel.buffer) });
    else if (reply.kind === 'decoded')
      self.postMessage(reply, {
        transfer: [
          ...reply.samples.map((channel) => channel.buffer),
          ...reply.peaks.levels.map((level) => level.minMax.buffer),
        ],
      });
    else self.postMessage(reply);
  });
};
