import { computed, ref, watch } from 'vue';
import { clipboardTick } from '../core/formats/bmse';
import { defineStore } from 'pinia';
import {
  createDivision,
  setStartDefinition,
  transposeDefinitions,
  type DivisionSetting,
} from '../core/bmhelper';
import { readBmh, writeBmh, type BmhProject, type BmhNameChange } from '@gumi-conqueror/bmh-file';
import { inspectSmf, readSmfSequence, writeSmfSequence } from '../core/formats/smf';
import { useEditorStore } from '../slicing/editor-store';
import type { HistoryKey } from '../core/messages';
import {
  bmhelperDocumentSchema,
  bmhelperFromDocument,
  bmhelperToDocument,
} from '../project/bmhelper';

/**
 * BMHelper work is part of the project document, so undo, saving and recovery
 * cover it. This store keeps only what is not project data: the file name, the
 * selected division and the saved state of the `.bmh` file.
 */
export const useBmhelperStore = defineStore('bmhelper', () => {
  const editor = useEditorStore();
  const document = computed(() => editor.document.bmhelper);
  // The UTF-8 document owns names and numbering mode. BMH conversion happens only at file IO.
  const project = computed(() =>
    document.value ? bmhelperFromDocument(bmhelperDocumentSchema.parse(document.value)) : null,
  );
  const payload = computed(() => (document.value === null ? null : JSON.stringify(document.value)));
  const name = ref('');
  const selectedIndex = ref(0);
  const savedPayload = ref<string | null>(null);
  const dirty = computed(() => project.value !== null && payload.value !== savedPayload.value);
  const selectedDivision = computed(() => project.value?.divisions[selectedIndex.value] ?? null);
  watch(
    () => editor.documentGeneration,
    () => {
      name.value = '';
      selectedIndex.value = 0;
      savedPayload.value = payload.value;
    },
    { flush: 'sync' },
  );
  watch(
    project,
    (value) => {
      selectedIndex.value = Math.min(
        selectedIndex.value,
        Math.max(0, (value?.divisions.length ?? 0) - 1),
      );
    },
    { flush: 'sync' },
  );
  /** Stores the BMHelper project in the document as one undo step with the name `step`. */
  function commitProject(step: HistoryKey, next: BmhProject): void {
    const nextDocument = bmhelperToDocument(next);
    editor.transact(step, (draft) => {
      draft.bmhelper = nextDocument;
    });
  }
  function inspectMidi(bytes: Uint8Array) {
    const inspection = inspectSmf(bytes);
    if (inspection.tracks.every((track) => track.noteCount === 0)) throw new Error('no-notes');
    return inspection;
  }
  function importMidi(
    bytes: Uint8Array,
    filename: string,
    trackIndex: number,
    channels: ReadonlySet<number>,
  ): void {
    const source = readSmfSequence(bytes, trackIndex, channels);
    if (source.notes.length === 0) throw new Error('no-notes');
    commitProject('bmhImportMidi', { source, divisions: [] });
    name.value = filename.replace(/\.(mid|midi|smf)$/i, '');
    selectedIndex.value = 0;
  }
  function addDivision(setting: DivisionSetting): void {
    if (!project.value) throw new Error('no-project');
    const next = structuredClone(project.value);
    next.divisions.push(createDivision(next.source, setting));
    commitProject('bmhNewDivision', next);
    selectedIndex.value = next.divisions.length - 1;
  }
  function selectDivision(index: number): void {
    if (Number.isInteger(index) && project.value?.divisions[index]) selectedIndex.value = index;
  }
  function renameDivision(name: string): void {
    if (!project.value?.divisions[selectedIndex.value]) return;
    const next = structuredClone(project.value);
    next.divisions[selectedIndex.value].name = name;
    commitProject('bmhRenameDivision', next);
  }
  function deleteDivision(index = selectedIndex.value): void {
    if (!Number.isInteger(index) || !project.value?.divisions[index]) return;
    const next = structuredClone(project.value);
    next.divisions.splice(index, 1);
    commitProject('bmhDeleteDivision', next);
  }
  function transpose(delta: 1 | -1): void {
    const next = project.value ? structuredClone(project.value) : null;
    const division = next?.divisions[selectedIndex.value];
    if (!next || !division) return;
    transposeDefinitions(division, delta);
    commitProject('bmhNumbers', next);
  }
  function setStart(start: number): void {
    const next = project.value ? structuredClone(project.value) : null;
    const division = next?.divisions[selectedIndex.value];
    if (!next || !division) return;
    setStartDefinition(division, start);
    commitProject('bmhStartNumber', next);
  }
  function exportMidiBytes(): Uint8Array {
    const division = selectedDivision.value;
    if (!division) throw new Error('no-division');
    return writeSmfSequence({
      quantize: division.quantize,
      notes: division.recording,
      pitches: [],
      controls: [],
    });
  }
  function openProject(bytes: Uint8Array, filename: string): void {
    const next = readBmh(bytes);
    if (!next.source.notes.length) throw new Error('no-notes');
    commitProject('bmhOpen', next);
    name.value = filename.replace(/\.bmh$/i, '');
    selectedIndex.value = 0;
    savedPayload.value = payload.value;
  }
  /** A completed save updates its byte baseline, never a newer project's state. */
  async function saveBmhProject(
    save: (bytes: Uint8Array, nameChanges: BmhNameChange[]) => Promise<boolean>,
  ): Promise<boolean> {
    if (!project.value) throw new Error('no-project');
    const nameChanges: BmhNameChange[] = [];
    const bytes = writeBmh(project.value, (change) => nameChanges.push(change));
    const generation = editor.documentGeneration;
    const savingPayload = payload.value;
    if (!(await save(bytes, nameChanges))) return false;
    // A lossy legacy export does not save the original Unicode names.
    if (generation === editor.documentGeneration && nameChanges.length === 0)
      savedPayload.value = savingPayload;
    return true;
  }
  /** The recording positions of the selected division as markers on the timeline. */
  function cutTicks(): number[] {
    const division = selectedDivision.value;
    return division
      ? division.recording.map((note) => clipboardTick(note.position, division.quantize))
      : [];
  }
  return {
    project,
    name,
    selectedIndex,
    selectedDivision,
    dirty,
    inspectMidi,
    importMidi,
    addDivision,
    selectDivision,
    renameDivision,
    deleteDivision,
    transpose,
    setStart,
    exportMidiBytes,
    openProject,
    saveBmhProject,
    cutTicks,
  };
});
