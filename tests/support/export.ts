import { defaultSelection, exportJobs, markerRows } from '../../src/export/export-plan';
import type { Exporter } from '../../src/export/exporter';
import type { EditorStore } from '../../src/slicing/editor-store';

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
