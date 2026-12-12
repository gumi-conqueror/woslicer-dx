/** The side panels, in the order of their switches. WorkspacePanels.vue shows each one. */
export const PANEL_IDS = [
  'source',
  'cuts',
  'detect',
  'processing',
  'output',
  'bmhelper',
  'controls',
] as const;
export type PanelId = (typeof PANEL_IDS)[number];

/**
 * The open panels at the first start: none, so the timeline has the full window. The timeline
 * itself asks to open or relink the audio, and the switches open the panels.
 */
export const DEFAULT_OPEN_PANELS: readonly PanelId[] = [];

/**
 * The open panels of a stored list, oldest first: each known panel once. Unknown entries are
 * dropped, as a panel of another version. A value that is not a list gives `null`.
 */
export function openPanelList(value: unknown): PanelId[] | null {
  if (!Array.isArray(value)) return null;
  const panels: PanelId[] = [];
  for (const item of value) {
    const id = PANEL_IDS.find((panel) => panel === item);
    if (id && !panels.includes(id)) panels.push(id);
  }
  return panels;
}
