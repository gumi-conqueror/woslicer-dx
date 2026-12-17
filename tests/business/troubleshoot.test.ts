import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { chosen, createTestApp } from '../support/app';
import { wavFile } from '../support/audio';
import { setupI18n } from '../../src/i18n/setup';
import { applyBindingOverrides, BINDINGS } from '../../src/input/bindings';
import { useBindingOverrides } from '../../src/input/binding-overrides';
import { useWheelLayout } from '../../src/input/wheel-layout';
import type { BuildIdentity } from '../../src/platform/contracts';
import TroubleshootDialog from '../../src/app/components/TroubleshootDialog.vue';

enableAutoUnmount(afterEach);

/** Shows the dialog in `language`; `refresh` clicks Refresh and returns the diagnostics. */
function setup(language: string, identity: BuildIdentity | null = null) {
  const f = createTestApp();
  const localization = setupI18n(f.pinia, { storage: null, locales: [language] });
  onTestFinished(() => localization.stop());
  const wrapper = mount(TroubleshootDialog, {
    props: { modelValue: true, identity },
    global: {
      plugins: [f.pinia, localization.i18n],
      provide: f.provide,
      stubs: { ElDialog: { template: '<div><slot /></div>' } },
    },
  });
  async function refresh(): Promise<unknown> {
    await wrapper.get('button').trigger('click');
    await flushPromises();
    return JSON.parse(wrapper.get('pre').text());
  }
  return { f, wrapper, refresh };
}

it('shows in the diagnostics how much memory the decoded audio of each track holds', async () => {
  const { f, refresh } = setup('en');
  await f.workspace.loadAudio(
    chosen({
      name: 'stereo.wav',
      reference: null,
      bytes: wavFile([new Int16Array(480000), new Int16Array(480000)]),
    }),
  );
  f.opened = { name: 'mono.wav', reference: null, bytes: wavFile([new Int16Array(240000)]) };
  await f.run('add-track');
  // Two four-byte copies of each sample, and peaks of 256 frames and every fourth level:
  // 10 s stereo: 7,680,000 + 20,024 bytes = 7.3 MiB; 5 s mono: 1,920,000 + 10,016 bytes = 1.8 MiB.
  expect(await refresh()).toMatchObject({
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
  expect(await refresh()).toMatchObject({
    memory: { decodedAudioMiB: 7.3, tracks: [{ track: 1, MiB: 7.3 }] },
  });
});

it('tells in the diagnostics whether the user changed the bindings and the wheels', async () => {
  onTestFinished(() => {
    localStorage.clear();
    applyBindingOverrides({});
  });
  const { f, refresh } = setup('en');
  expect(await refresh()).toMatchObject({ customBindings: false, customWheels: false });
  const bindings = useBindingOverrides(f.pinia);
  const wheels = useWheelLayout(f.pinia);
  bindings.clear(BINDINGS[0], 'keyboard');
  wheels.setSlot(0, 0, null);
  expect(await refresh()).toMatchObject({ customBindings: true, customWheels: true });
  bindings.restoreAll();
  wheels.reset();
  expect(await refresh()).toMatchObject({ customBindings: false, customWheels: false });
});

it('copies the diagnostics and opens the report form of the current language', async () => {
  const open = vi.spyOn(window, 'open').mockReturnValue(null);
  onTestFinished(() => open.mockRestore());
  const { wrapper, refresh } = setup('ja', {
    name: 'woslicer-dx',
    version: '2.0.0',
    commit: '0123456',
    dirty: false,
    builtAt: '2026-12-17T00:00:00Z',
    repositoryUrl: 'https://github.com/owner/repo',
  });
  await refresh();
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
