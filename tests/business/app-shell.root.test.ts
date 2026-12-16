import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { afterEach, expect, it, vi } from 'vitest';
import { nextTick, type ComponentPublicInstance } from 'vue';
import { ElMessageBox, type MessageBoxData } from 'element-plus';
import App from '../../src/app/App.vue';
import ApplicationMenu from '../../src/app/components/ApplicationMenu.vue';
import WindowTitlebar from '../../src/app/components/WindowTitlebar.vue';
import SettingsDialog from '../../src/app/components/SettingsDialog.vue';
import CalibrationDialog from '../../src/calibration/CalibrationDialog.vue';
import { pinia, localization } from '../../src/app/runtime';
import { useEditorStore } from '../../src/slicing/editor-store';
import { useCalibrationStore } from '../../src/calibration/store';
import { useUiPreferencesStore } from '../../src/ui/preferences';
import WarningPicture from '../../src/ui/WarningPicture.vue';
import { deferred } from '../support/app';
import { editorSource } from '../support/web-audio';

/**
 * What Element Plus resolves a confirmed box with: the action string. Its
 * declared result type also has the fields of a prompt box, which a
 * confirmation never carries, so the plain string needs this one assertion.
 */
const confirmed = 'confirm' as MessageBoxData;

const effects = vi.hoisted(() => ({
  stopAudio: vi.fn(),
  disposeAudio: vi.fn(),
  restore: vi.fn(async () => {}),
  reset: vi.fn(async () => {}),
  openProject: vi.fn(async () => {}),
  disposeWorkspace: vi.fn(async () => {}),
  flushSession: vi.fn(async () => {}),
  keydown: vi.fn(),
  execute: vi.fn(),
}));
vi.mock('../../src/platform', () => ({
  getPlatform: () => ({
    kind: 'browser',
    setTheme: async () => {},
    setAppIcon: async () => {},
    watchDrops: () => () => {},
  }),
  // Intentionally unresolved: mounting and interaction must not wait for build metadata.
  getBuildIdentity: () => new Promise(() => {}),
}));
vi.mock('../../src/workspace/workspace', () => ({
  createWorkspace: () => ({
    restoreSession: effects.restore,
    reset: effects.reset,
    openProject: effects.openProject,
    dispose: effects.disposeWorkspace,
    flushSession: effects.flushSession,
  }),
  provideWorkspace: () => {},
}));
vi.mock('../../src/playback', () => ({
  createPlayback: () => ({
    stop: effects.stopAudio,
    dispose: effects.disposeAudio,
    getAudioContext: () => null,
  }),
  providePlayback: () => {},
}));
vi.mock('../../src/commands/commands', async (original) => ({
  ...(await original<typeof import('../../src/commands/commands')>()),
  createCommands: ({
    hosts,
  }: {
    hosts: {
      close: () => Promise<void>;
      openProject: () => Promise<void>;
      openDialog: (id: 'help' | 'about') => void;
      calibrate: () => void;
      customizeToolbars?: () => void;
      report: (error: unknown) => void;
    };
  }) => {
    async function execute(command: string) {
      effects.execute(command);
      if (command === 'close-project') await hosts.close();
      if (command === 'open-project') await hosts.openProject();
      if (command === 'calibrate') hosts.calibrate();
      if (command === 'help' || command === 'about') hosts.openDialog(command);
      if (command === 'customize-toolbars') hosts.customizeToolbars?.();
    }
    return { run: (command: string) => execute(command).catch(hosts.report) };
  },
}));
vi.mock('../../src/input/keyboard', () => ({ handleKeyDown: effects.keydown }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
  useEditorStore(pinia).reset();
});
// Registered last, so it runs first: the app unmounts before the shared store is reset.
enableAutoUnmount(afterEach);
function render() {
  return mount(App, {
    global: {
      plugins: [pinia, localization.i18n],
      stubs: {
        ToolbarArea: true,
        WorkspacePanels: true,
        StatusBar: true,
        TimelineEditor: true,
        CalibrationDialog: true,
        AboutDialog: true,
        HelpDialog: true,
      },
    },
  });
}

it('mounts without Suspense or build metadata and releases owned subscriptions on unmount', async () => {
  const wrapper = render();
  expect(wrapper.find('main').exists()).toBe(true);
  await flushPromises();
  expect(effects.restore).toHaveBeenCalledOnce();
  expect(wrapper.find('[role="menubar"]').exists()).toBe(true);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
  expect(effects.keydown).toHaveBeenCalledOnce();
  wrapper.unmount();
  await flushPromises();
  expect(effects.disposeAudio).toHaveBeenCalledOnce();
  expect(effects.disposeWorkspace).toHaveBeenCalledOnce();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
  expect(effects.keydown).toHaveBeenCalledOnce();
});
it('cancels native exit with dirty work and flushes recovery after approval', async () => {
  const editor = useEditorStore(pinia);
  editor.setDocumentOptions({ bpm: 175 });
  const confirm = vi
    .spyOn(ElMessageBox, 'confirm')
    .mockRejectedValueOnce('cancel')
    .mockResolvedValueOnce(confirmed);
  const wrapper = render();
  const beforeClose = wrapper
    .findComponent<ComponentPublicInstance<{ beforeClose: () => Promise<boolean> }>>(WindowTitlebar)
    .props('beforeClose');
  expect(await beforeClose()).toBe(false);
  expect(effects.flushSession).not.toHaveBeenCalled();
  expect(await beforeClose()).toBe(true);
  expect(confirm).toHaveBeenCalledTimes(2);
  expect(effects.flushSession).toHaveBeenCalledOnce();
  expect(effects.stopAudio).toHaveBeenCalledOnce();
});
it('does not approve native exit when the recovery flush fails', async () => {
  const failure = new Error('Recovery unavailable');
  effects.flushSession.mockRejectedValueOnce(failure);
  const wrapper = render();
  await expect(
    wrapper
      .findComponent<ComponentPublicInstance<{ beforeClose: () => Promise<boolean> }>>(
        WindowTitlebar,
      )
      .props('beforeClose')(),
  ).rejects.toThrow(failure);
});
it('shows the retro warning in the exit confirmation only while the retro icons are on', async () => {
  useEditorStore(pinia).setDocumentOptions({ bpm: 175 });
  const preferences = useUiPreferencesStore(pinia);
  const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(confirmed);
  const beforeClose = render()
    .findComponent<ComponentPublicInstance<{ beforeClose: () => Promise<boolean> }>>(WindowTitlebar)
    .props('beforeClose');
  try {
    preferences.setAppIcon('standard');
    expect(await beforeClose()).toBe(true);
    preferences.setAppIcon('retro');
    expect(await beforeClose()).toBe(true);
  } finally {
    preferences.setAppIcon('auto');
  }
  expect(confirm.mock.calls.map(([, , options]) => options?.icon)).toEqual([
    undefined,
    WarningPicture,
  ]);
});
it('opens calibration from toolbar, isolates keyboard dispatch, and applies its offset', async () => {
  const editor = useEditorStore(pinia);
  editor.setSource(editorSource(1));
  const wrapper = render();
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'calibrate');
  await nextTick();
  expect(effects.stopAudio).toHaveBeenCalledOnce();
  expect(wrapper.findComponent(CalibrationDialog).props('modelValue')).toBe(true);
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  expect(effects.keydown).not.toHaveBeenCalled();
  wrapper.findComponent(CalibrationDialog).vm.$emit('apply', 32);
  await nextTick();
  expect(useCalibrationStore(pinia).offsetMs).toBe(32);
});
it('opens the settings at the toolbar tab to customize toolbars', async () => {
  const wrapper = render();
  await flushPromises();
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'customize-toolbars');
  await flushPromises();
  expect(wrapper.findComponent(SettingsDialog).props('modelValue')).toBe(true);
  expect(document.querySelector('.el-tabs__item.is-active')?.textContent?.trim()).toBe('Toolbars');
  expect(document.querySelector('.toolbar-settings')).not.toBeNull();
});
it('resets the workspace through the command dispatcher after the close is confirmed', async () => {
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(confirmed);
  const wrapper = render();
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'close-project');
  await flushPromises();
  expect(effects.execute).toHaveBeenCalledWith('close-project');
  expect(effects.reset).toHaveBeenCalledOnce();
});

// The confirmations of App.vue share one lock; closing the project holds it until the reset ends.
function makeDirty(): void {
  const editor = useEditorStore(pinia);
  // The default document already has the gate enabled; a same-value write is a
  // no-op transaction, so flip the current value to make the edit count.
  editor.setNoisegateEnabled(!editor.document.tracks[0].slicing.noisegateEnabled);
}

it('opens the project without a dialog while the document is clean', async () => {
  const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(confirmed);
  const wrapper = render();
  await flushPromises();
  expect(useEditorStore(pinia).isDirty).toBe(false);
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'open-project');
  await flushPromises();
  expect(confirmSpy).not.toHaveBeenCalled();
  expect(effects.openProject).toHaveBeenCalledOnce();
});

it.each([
  { answer: 'confirmed', rejection: null, opened: 1, failure: null },
  { answer: 'cancelled', rejection: 'cancel', opened: 0, failure: null },
  { answer: 'closed', rejection: 'close', opened: 0, failure: null },
  { answer: 'failed', rejection: new Error('confirm boom'), opened: 0, failure: 'confirm boom' },
])(
  'replaces a dirty project only when the dialog is confirmed, and releases the lock: $answer',
  async ({ rejection, opened, failure }) => {
    const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(confirmed);
    if (rejection) confirmSpy.mockRejectedValueOnce(rejection);
    const editor = useEditorStore(pinia);
    const wrapper = render();
    await flushPromises();
    makeDirty();
    wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'open-project');
    await flushPromises();
    expect(effects.openProject).toHaveBeenCalledTimes(opened);
    // A cancelled or closed dialog reports nothing; any other rejection is an error.
    expect(editor.isError).toBe(failure !== null);
    if (failure !== null) {
      expect(editor.status.segments[0]?.key).toBe('commandFailed');
      expect(editor.status.segments[0]?.params).toEqual({ message: failure });
    }
    // The lock is released: a later confirmation still runs.
    wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'open-project');
    await flushPromises();
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(effects.openProject).toHaveBeenCalledTimes(opened + 1);
  },
);

it('rejects reentry while a confirmation is pending and keeps one dialog', async () => {
  const answer = deferred<MessageBoxData>();
  vi.spyOn(ElMessageBox, 'confirm').mockReturnValue(answer.promise);
  const wrapper = render();
  await flushPromises();
  makeDirty();
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'open-project');
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'open-project');
  await flushPromises();
  expect(ElMessageBox.confirm).toHaveBeenCalledOnce();
  expect(effects.openProject).not.toHaveBeenCalled();
  answer.resolve(confirmed);
  await flushPromises();
  expect(effects.openProject).toHaveBeenCalledOnce();
});

it('blocks repeated close commands and keyboard dispatch while a reset is pending', async () => {
  const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(confirmed);
  const resetting = deferred();
  effects.reset.mockReturnValueOnce(resetting.promise);
  const wrapper = render();
  await flushPromises();
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'close-project');
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'close-project');
  await flushPromises();
  expect(confirmSpy).toHaveBeenCalledOnce();
  expect(effects.reset).toHaveBeenCalledOnce();
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'x' }));
  expect(effects.keydown).not.toHaveBeenCalled();
  resetting.resolve();
  await flushPromises();
  expect(effects.reset).toHaveBeenCalledOnce();
});

it('releases the close lock and surfaces the error when the reset fails', async () => {
  const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(confirmed);
  effects.reset.mockRejectedValueOnce(new Error('disk full'));
  const editor = useEditorStore(pinia);
  const wrapper = render();
  await flushPromises();
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'close-project');
  await flushPromises();
  expect(effects.reset).toHaveBeenCalledOnce();
  expect(editor.isError).toBe(true);
  expect(editor.status.segments[0]?.key).toBe('commandFailed');
  expect(editor.status.segments[0]?.params).toEqual({ message: 'disk full' });
  // The lock is released: a second close re-confirms and retries the reset.
  // (Workspace clearing after a successful reset is pinned by the dedicated
  // close test above; this file shares one pinia across tests.)
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'close-project');
  await flushPromises();
  expect(confirmSpy).toHaveBeenCalledTimes(2);
  expect(effects.reset).toHaveBeenCalledTimes(2);
  expect(effects.stopAudio).toHaveBeenCalledTimes(2);
});

it('keeps the workspace and releases the lock when the close dialog is cancelled', async () => {
  const confirmSpy = vi.spyOn(ElMessageBox, 'confirm').mockRejectedValue('cancel');
  const wrapper = render();
  await flushPromises();
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'close-project');
  await flushPromises();
  expect(effects.reset).not.toHaveBeenCalled();
  vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue(confirmed);
  wrapper.findComponent(ApplicationMenu).vm.$emit('command', 'close-project');
  await flushPromises();
  expect(confirmSpy).toHaveBeenCalledTimes(2);
  expect(effects.reset).toHaveBeenCalledOnce();
});
