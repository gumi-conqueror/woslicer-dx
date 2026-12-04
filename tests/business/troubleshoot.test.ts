import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, onTestFinished } from 'vitest';
import { chosen, createTestApp } from '../support/app';
import { wavFile } from '../support/audio';
import { setupI18n } from '../../src/i18n/setup';
import TroubleshootDialog from '../../src/app/components/TroubleshootDialog.vue';

enableAutoUnmount(afterEach);

it('shows in the diagnostics how much memory the decoded audio of each track holds', async () => {
  const f = createTestApp();
  const localization = setupI18n(f.pinia, { storage: null, locales: ['en'] });
  onTestFinished(() => localization.stop());
  await f.workspace.loadAudio(
    chosen({
      name: 'stereo.wav',
      reference: null,
      bytes: wavFile([new Int16Array(480000), new Int16Array(480000)]),
    }),
  );
  f.opened = { name: 'mono.wav', reference: null, bytes: wavFile([new Int16Array(240000)]) };
  await f.run('add-track');
  const wrapper = mount(TroubleshootDialog, {
    props: { modelValue: true, identity: null },
    global: {
      plugins: [f.pinia, localization.i18n],
      provide: f.provide,
      stubs: { ElDialog: { template: '<div><slot /></div>' } },
    },
  });
  await wrapper.findAll('button')[0]?.trigger('click');
  await flushPromises();
  const diagnostics: unknown = JSON.parse(wrapper.get('pre').text());
  // Three four-byte copies of each sample, and peaks of 256 frames and every fourth level:
  // 10 s stereo: 11,520,000 + 20,024 bytes = 11.0 MiB; 5 s mono: 2,880,000 + 10,016 bytes = 2.8 MiB.
  expect(diagnostics).toMatchObject({
    memory: {
      decodedAudioMiB: 13.8,
      tracks: [
        { track: 1, MiB: 11 },
        { track: 2, MiB: 2.8 },
      ],
    },
  });
});
