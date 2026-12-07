import { readFileSync } from 'node:fs';
import { initSync } from '@gumi-conqueror/audio-decode';
import { AudioBufferDouble } from './web-audio';

// Use the actual shipped WASM in Node tests, where browser asset URLs cannot be fetched.
initSync({ module: readFileSync('node_modules/@gumi-conqueror/audio-decode/index_bg.wasm') });
// The page keeps decoded audio in a playback buffer. The test DOM has no Web Audio, and this
// global stays for every test, unlike a stub.
Object.assign(globalThis, { AudioBuffer: AudioBufferDouble });
