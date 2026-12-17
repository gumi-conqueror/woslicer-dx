import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { defineComponent, h } from 'vue';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import BMHelperPanel from '../../src/bmhelper/BMHelperPanel.vue';
import { useBmhelperStore } from '../../src/bmhelper/store';
import { useEditorStore } from '../../src/slicing/editor-store';
import { createEditorActions, editorActionsKey } from '../../src/slicing/editor-actions';
import { createWorkspace, workspaceKey } from '../../src/workspace/workspace';
import type { OpenedFile, Platform } from '../../src/platform/contracts';
import { defaultDivisionSetting } from '../../src/core/bmhelper';
import { writeSmfSequence } from '../../src/core/formats/smf';
import { memoryPlatform, mountPlugins } from '../support/app';

enableAutoUnmount(afterEach);

/**
 * Dialog double for every panel test: renders the default slot (settings
 * form, definition textarea) and the footer slot (dialog action buttons),
 * which VTU auto-stubs drop. Each dialog instance records its emit function
 * in template order — the settings dialog mounts first, the definitions
 * dialog second.
 */
const dialogEmits: Array<(event: 'update:modelValue' | 'closed', ...args: unknown[]) => void> = [];
const dialogStub = defineComponent({
  name: 'ElDialog',
  emits: ['update:modelValue', 'closed'],
  setup(_, { slots, emit }) {
    dialogEmits.push(emit);
    return () => h('div', [slots.default?.(), slots.footer?.()]);
  },
});

/**
 * The shared in-memory platform, with spies on the three calls these tests
 * check. The return type stays inferred: annotating Platform would widen the
 * spies into plain method signatures.
 */
function createPlatform() {
  return {
    ...memoryPlatform().platform,
    openFile: vi.fn<Platform['openFile']>(() => Promise.resolve(null)),
    saveFile: vi.fn<Platform['saveFile']>(() => Promise.resolve(true)),
    writeClipboard: vi.fn<Platform['writeClipboard']>(async () => {}),
  } satisfies Platform;
}

function mountPanel(options: {
  platform: Platform;
  /** Store mutations to run before the first render. */
  setup?: (store: ReturnType<typeof useBmhelperStore>) => void;
}) {
  const { pinia, plugins } = mountPlugins();
  const editor = useEditorStore(pinia);
  const workspace = createWorkspace({ platform: options.platform, editor });
  onTestFinished(() => workspace.dispose());
  const store = useBmhelperStore(pinia);
  options.setup?.(store);
  dialogEmits.length = 0;
  const wrapper = mount(BMHelperPanel, {
    global: {
      plugins,
      provide: {
        [workspaceKey as symbol]: workspace,
        [editorActionsKey as symbol]: createEditorActions(editor),
      },
      stubs: { PianoRoll: true, ElDialog: dialogStub },
    },
  });
  return {
    wrapper,
    store,
    editor,
    findButton: (text: string) => {
      const found = wrapper.findAll('button').find((value) => value.text() === text);
      if (!found) throw new Error(`Missing button: ${text}`);
      return found;
    },
  };
}

function oneNoteMidi(quantize: number): Uint8Array {
  return writeSmfSequence({
    quantize,
    notes: [{ position: 0, gate: 120, nn: 60, vel: 100 }],
    controls: [],
    pitches: [],
  });
}

function importOneNote(store: ReturnType<typeof useBmhelperStore>, midi: Uint8Array): void {
  const track = store.inspectMidi(midi).tracks.find((value) => value.noteCount > 0)?.index ?? 0;
  store.importMidi(midi, 'sample.mid', track, new Set([0]));
}

/**
 * The panel with `sample.mid` imported: one note at position 0, 480 ticks per beat. A division
 * named `name` with the default settings is selected.
 */
function panelWithDivision(platform: Platform, name = 'recording') {
  return mountPanel({
    platform,
    setup: (store) => {
      importOneNote(store, oneNoteMidi(480));
      store.addDivision(defaultDivisionSetting(name, 480));
    },
  });
}

it('exports converted BMH names with a warning and keeps Unicode DX work', async () => {
  const platform = createPlatform();
  const harness = panelWithDivision(platform, 'keep');
  platform.openFile.mockResolvedValue({
    name: 'replacement.mid',
    bytes: oneNoteMidi(960),
    reference: 'replacement',
  });
  await harness.findButton('Import MIDI').trigger('click');
  await flushPromises();
  const name = harness.wrapper
    .findAll<HTMLInputElement>('form input')
    .find((input) => input.element.value === 'division 2');
  if (!name) throw new Error('Expected the division name field');
  await name.setValue('🎵');
  await harness.wrapper.find('form').trigger('submit');
  await flushPromises();
  expect(harness.store.selectedDivision?.name).toBe('🎵');
  const before = structuredClone(harness.store.project);
  await harness.findButton('Save project').trigger('click');
  await flushPromises();
  expect(harness.wrapper.text()).toContain('CP932');
  expect(harness.wrapper.text()).toContain('??');
  expect(platform.saveFile).toHaveBeenCalledOnce();
  expect(harness.store.project).toEqual(before);
  expect(harness.store.dirty).toBe(true);
  const rename = harness.wrapper.get<HTMLInputElement>('.division-name input');
  await rename.setValue('recording');
  await rename.trigger('change');
  await flushPromises();
  expect(harness.store.selectedDivision?.name).toBe('recording');
  await harness.findButton('Save project').trigger('click');
  await flushPromises();
  expect(platform.saveFile).toHaveBeenCalledTimes(2);
  expect(harness.store.selectedDivision?.name).toBe('recording');
  expect(harness.store.dirty).toBe(false);
});

it('applies 48-per-beat cuts to the timeline and saves the project and the recording MIDI', async () => {
  const platform = createPlatform();
  const harness = panelWithDivision(platform);
  await harness.findButton('Apply markers to timeline').trigger('click');
  expect(harness.editor.ticks).toEqual([0]);
  await harness.findButton('Save project').trigger('click');
  await flushPromises();
  expect(platform.saveFile).toHaveBeenCalledWith('bmh', 'sample.bmh', expect.any(Uint8Array));
  expect(harness.store.dirty).toBe(false);
  await harness.findButton('Export recording MIDI').trigger('click');
  await flushPromises();
  expect(platform.saveFile).toHaveBeenCalledWith('midi', 'recording.mid', expect.any(Uint8Array));
});

it('converts dialog beat settings to ticks at the project quantize and truncates fractions', async () => {
  const platform = createPlatform();
  const midi = writeSmfSequence({
    quantize: 100,
    notes: [
      { position: 0, gate: 120, nn: 60, vel: 100 },
      { position: 400, gate: 200, nn: 62, vel: 80 },
    ],
    controls: [],
    pitches: [],
  });
  const harness = mountPanel({
    platform,
    setup: (store) => {
      importOneNote(store, midi);
    },
  });
  await harness.findButton('New division').trigger('click');
  await flushPromises();
  // Dialog fields are beat-level: the tick defaults of the original dialog
  // are divided by the 480-tick reference before display.
  const inputs = harness.wrapper.findAll<HTMLInputElement>('.settings-grid .el-input-number input');
  expect(inputs.map((input) => input.element.value)).toEqual(['0', '1', '0.125', '5', '0.5']);
  // 0.125 beat × 100 ticks = 12.5 ticks; the stored value must truncate.
  await inputs[0].setValue('0.125');
  await harness.wrapper.find('form').trigger('submit');
  await flushPromises();
  const division = harness.store.selectedDivision;
  if (!division) throw new Error('expected the new division');
  expect(division.quantize).toBe(100);
  // First note sits at the truncated head margin (12, not 12.5); the second
  // note follows one full min-interval beat plus the gate, rounded up to the
  // next 100-tick beat boundary (12 + 100 + 120 → 300).
  expect(division.recording.map((note) => [note.nn, note.position])).toEqual([
    [60, 12],
    [62, 300],
  ]);
});

it('shows the definition numbers of the selected division', () => {
  const harness = panelWithDivision(createPlatform());
  expect(harness.wrapper.find('span.definitions').text()).toBe('01');
});

it('copies the cut positions of the recording in the 011 column', async () => {
  const platform = createPlatform();
  const harness = panelWithDivision(platform);
  await harness.findButton('Copy markers').trigger('click');
  await flushPromises();
  // The recording has one note at position 0.
  expect(platform.writeClipboard).toHaveBeenLastCalledWith(
    'BMSE ClipBoard Object Data Format\r\n011000000001\r\n',
  );
});

it('copies the source notes with their definition numbers as a BMS sequence', async () => {
  const platform = createPlatform();
  const harness = panelWithDivision(platform);
  await harness.findButton('Copy BMS sequence').trigger('click');
  await flushPromises();
  // The source note at position 0 plays definition 01 in BGM lane 101.
  expect(platform.writeClipboard).toHaveBeenLastCalledWith(
    'BMSE ClipBoard Object Data Format\r\n101000000001\r\n',
  );
});

it('previews and copies the WAV definitions with the project name as the file name', async () => {
  const platform = createPlatform();
  const harness = panelWithDivision(platform);
  await harness.findButton('WAV definitions').trigger('click');
  expect(harness.wrapper.find('textarea').element.value).toBe('#WAV01 sample_000.wav\r\n');
  await harness.findButton('Copy').trigger('click');
  await flushPromises();
  expect(platform.writeClipboard).toHaveBeenLastCalledWith('#WAV01 sample_000.wav\r\n');
});

it('keeps the pending MIDI until the settings dialog finishes closing', async () => {
  const platform = createPlatform();
  const openedMidi: OpenedFile = { name: 'sample.mid', bytes: oneNoteMidi(480), reference: null };
  platform.openFile.mockResolvedValue(openedMidi);
  const harness = mountPanel({ platform });
  await harness.findButton('Import MIDI').trigger('click');
  await flushPromises();
  const channels = () => harness.wrapper.find('[aria-label="MIDI channels"]');
  expect(channels().exists()).toBe(true);
  const emitSettingsDialog = (event: 'update:modelValue' | 'closed', ...args: unknown[]) => {
    const emit = dialogEmits[0];
    if (!emit) throw new Error('Missing settings dialog emit');
    emit(event, ...args);
  };
  // Cancel closes the dialog first; the pending file clears only on 'closed'.
  emitSettingsDialog('update:modelValue', false);
  await flushPromises();
  expect(channels().exists()).toBe(true);
  emitSettingsDialog('closed');
  await flushPromises();
  expect(channels().exists()).toBe(false);
  // Reopening the dialog for a plain new division stays without the picker.
  await harness.findButton('New division').trigger('click');
  await flushPromises();
  expect(channels().exists()).toBe(false);
});
