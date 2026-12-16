import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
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
  // Two four-byte copies of each sample, and peaks of 256 frames and every fourth level:
  // 10 s stereo: 7,680,000 + 20,024 bytes = 7.3 MiB; 5 s mono: 1,920,000 + 10,016 bytes = 1.8 MiB.
  expect(diagnostics).toMatchObject({
    memory: {
      decodedAudioMiB: 9.2,
      tracks: [
        { track: 1, MiB: 7.3 },
        { track: 2, MiB: 1.8 },
      ],
    },
  });
  // A track that is off holds no audio.
  await f.run('toggle-track-enabled');
  await flushPromises();
  await wrapper.findAll('button')[0]?.trigger('click');
  await flushPromises();
  expect(JSON.parse(wrapper.get('pre').text())).toMatchObject({
    memory: { decodedAudioMiB: 7.3, tracks: [{ track: 1, MiB: 7.3 }] },
  });
});

it('copies the diagnostics and opens the report form of the current language', async () => {
  const f = createTestApp();
  const localization = setupI18n(f.pinia, { storage: null, locales: ['ja'] });
  onTestFinished(() => localization.stop());
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  onTestFinished(() => open.mockRestore());
  const wrapper = mount(TroubleshootDialog, {
    props: {
      modelValue: true,
      identity: {
        name: 'woslicer-dx',
        version: '2.0.0',
        commit: '0123456',
        dirty: false,
        builtAt: '2026-12-17T00:00:00Z',
        repositoryUrl: 'https://github.com/owner/repo',
      },
    },
    global: {
      plugins: [f.pinia, localization.i18n],
      provide: f.provide,
      stubs: { ElDialog: { template: '<div><slot /></div>' } },
    },
  });
  await wrapper.findAll('button')[0]?.trigger('click');
  await flushPromises();
  await wrapper
    .findAll('button')
    .find((button) => button.text() === '問題を報告')
    ?.trigger('click');
  await flushPromises();
  expect(open).toHaveBeenCalledWith(
    'https://github.com/owner/repo/issues/new?template=report-ja.yml',
    '_blank',
    'noopener,noreferrer',
  );
  expect(await navigator.clipboard.readText()).toBe(wrapper.get('pre').text());
  expect(wrapper.get('[role="status"]').text()).toBe(
    '診断情報をコピー済み。報告フォームに貼り付け。',
  );
});
