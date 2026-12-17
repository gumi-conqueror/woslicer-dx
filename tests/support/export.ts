import { defaultSelection, exportJobs, markerRows } from '../../src/export/export-plan';
import type { Exporter } from '../../src/export/exporter';
import type { OutputFile } from '../../src/platform/contracts';
import type { EditorStore } from '../../src/slicing/editor-store';

/**
 * The samples of a slice file that the export wrote: 16-bit PCM after a 44-byte WAV header.
 * In a mono file, each sample is one frame.
 */
export function sliceSamples(file: OutputFile): Int16Array {
  return new Int16Array(file.bytes.slice(44).buffer);
}

/** The plan that the export window starts with, as its Export button gives it. */
export function windowPlan(f: { editor: EditorStore; exporter: Exporter }) {
  const { tracks } = f.editor.document;
  const rows = markerRows(tracks);
  return exportJobs(
    tracks,
    rows,
    defaultSelection(rows, (trackId) => f.exporter.canExport(trackId)),
  );
}
