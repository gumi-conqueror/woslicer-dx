import { shallowRef, watch } from 'vue';
import { defineStore } from 'pinia';
import { isAppCommand, type AppCommand, type CommandGroup } from './commands';
import { preferenceStorage } from '../ui/preference-storage';

/** The toolbars, in their default order. */
export const TOOLBAR_IDS = ['edit', 'timing', 'playback', 'output'] as const;
export type ToolbarId = (typeof TOOLBAR_IDS)[number];

interface ControlDefinition {
  /** Message key of the label beside the control and in the customize list. */
  label: string;
  /** The help group that the customize list shows the control in. */
  group: CommandGroup;
  /** Commands that step the value down and up. The tooltip of the control names their keys. */
  steps?: readonly [AppCommand, AppCommand];
}
/**
 * Value controls that a toolbar can hold beside commands. Each one changes a value directly:
 * a number field, a list or a slider. Their ids are different from the command ids.
 */
export const TOOLBAR_CONTROLS = {
  bpm: { label: 'chrome.bpmLabel', group: 'edit' },
  shift: { label: 'chrome.shiftLabel', group: 'edit' },
  grid: { label: 'chrome.gridLabel', group: 'navigation', steps: ['grid-down', 'grid-up'] },
  volume: { label: 'chrome.titleVolume', group: 'playback' },
  rate: { label: 'chrome.rateLabel', group: 'playback', steps: ['rate-down', 'rate-up'] },
  // The cue sound and its volume, in one control.
  cue: { label: 'chrome.cueLabel', group: 'playback' },
  'clip-start': {
    label: 'chrome.clipStartNoLabel',
    group: 'output',
    steps: ['clip-number-down', 'clip-number-up'],
  },
} as const satisfies Record<string, ControlDefinition>;
export type ToolbarControl = keyof typeof TOOLBAR_CONTROLS;
export const CONTROLS: readonly ToolbarControl[] = Object.keys(TOOLBAR_CONTROLS).filter(
  (value): value is ToolbarControl => Object.hasOwn(TOOLBAR_CONTROLS, value),
);
/** The commands that step the value of a control down and up; none for most controls. */
export function controlSteps(control: ToolbarControl): readonly AppCommand[] {
  const definition: ControlDefinition = TOOLBAR_CONTROLS[control];
  return definition.steps ?? [];
}

/** A command or a value control on a toolbar. */
export type ToolbarItem = AppCommand | ToolbarControl;
/** A line between groups of items. */
export const SEPARATOR = '|';
export type ToolbarEntry = ToolbarItem | typeof SEPARATOR;

/** What toolbar buttons show. A command without an icon shows its text in each mode. */
export const TOOLBAR_DISPLAYS = ['icons', 'icons-text', 'text'] as const;
export type ToolbarDisplay = (typeof TOOLBAR_DISPLAYS)[number];

export interface Toolbar {
  id: ToolbarId;
  visible: boolean;
  items: readonly ToolbarEntry[];
}
export interface ToolbarLayout {
  /** In the order of the toolbar area. */
  bars: readonly Toolbar[];
  /** A locked toolbar area has no grips, so a drag cannot move a toolbar by accident. */
  locked: boolean;
  display: ToolbarDisplay;
}

/**
 * Short text of a command on a toolbar button, where the menu label is too long. Other
 * commands show their menu label. The tooltip always gives the menu label.
 */
export const TOOLBAR_TEXT: Partial<Record<AppCommand, string>> = {
  'cut-selection': 'toolbar.cut',
  'copy-selection': 'chrome.copy',
  'paste-selection': 'toolbar.paste',
  'select-all': 'toolbar.selectAll',
  'clear-selection': 'toolbar.deselect',
  'place-marker': 'toolbar.addMarker',
  'delete-selection': 'toolbar.delete',
  'quantize-selection': 'chrome.quantize',
  'move-selection-earlier-grid': 'toolbar.earlier',
  'move-selection-later-grid': 'toolbar.later',
  'link-markers-all-tracks': 'toolbar.link',
  'unlink-markers': 'toolbar.unlink',
  'relink-markers': 'toolbar.relink',
  'toggle-shared-markers': 'chrome.sharedMarkers',
  'toggle-snap': 'chrome.snap',
  'play-pause': 'chrome.play',
  'toggle-follow-playhead': 'chrome.follow',
  'export-all': 'chrome.export',
  'toggle-ff': 'chrome.ffNumberingLabel',
};

/**
 * Commands with a list beside their button: the named steps of the undo history, which undo
 * or redo several steps at once, or related commands.
 */
export const TOOLBAR_MENUS: Partial<Record<AppCommand, 'history' | readonly AppCommand[]>> = {
  undo: 'history',
  redo: 'history',
  'export-all': ['export-slice'],
};

/** Commands that a toolbar can hold: every command that runs without arguments. */
export function toolbarCommand(value: unknown): value is AppCommand {
  return isAppCommand(value) && value !== 'recording-tap';
}
export function toolbarControl(value: unknown): value is ToolbarControl {
  return typeof value === 'string' && Object.hasOwn(TOOLBAR_CONTROLS, value);
}
export function toolbarItem(value: unknown): value is ToolbarItem {
  return toolbarCommand(value) || toolbarControl(value);
}
function toolbarEntry(value: unknown): value is ToolbarEntry {
  return value === SEPARATOR || toolbarItem(value);
}
export function toolbarId(value: unknown): value is ToolbarId {
  return TOOLBAR_IDS.some((id) => id === value);
}
function toolbarDisplay(value: unknown): value is ToolbarDisplay {
  return TOOLBAR_DISPLAYS.some((mode) => mode === value);
}

/**
 * The items of a toolbar without repeated items, and with separators only between items:
 * none at the ends and none next to another.
 */
export function normalizeItems(items: readonly ToolbarEntry[]): ToolbarEntry[] {
  const result: ToolbarEntry[] = [];
  for (const item of items) {
    const previous = result.at(-1);
    if (
      item === SEPARATOR ? previous !== undefined && previous !== SEPARATOR : !result.includes(item)
    )
      result.push(item);
  }
  if (result.at(-1) === SEPARATOR) result.pop();
  return result;
}

/** An item as the toolbar settings list it: with a line before it, or without. */
export interface ToolbarRow {
  item: ToolbarItem;
  lineBefore: boolean;
}
/** The items of a toolbar as rows. A separator becomes the line before the next item. */
export function toolbarRows(items: readonly ToolbarEntry[]): ToolbarRow[] {
  const rows: ToolbarRow[] = [];
  let line = false;
  for (const entry of items) {
    if (entry === SEPARATOR) line = rows.length > 0;
    else {
      rows.push({ item: entry, lineBefore: line });
      line = false;
    }
  }
  return rows;
}
/** A rectangle on the screen, as `getBoundingClientRect` gives it. */
export interface ScreenBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
/**
 * Where a dragged toolbar lands: beside the toolbar nearest to the pointer, before it or after
 * it by the side of its middle that the pointer is on. `index` is the position of that toolbar.
 */
export function dropPlace(
  boxes: readonly ScreenBox[],
  x: number,
  y: number,
): { index: number; after: boolean } | null {
  let place: { index: number; after: boolean } | null = null;
  let nearest = Infinity;
  for (const [index, box] of boxes.entries()) {
    const dx = Math.max(box.left - x, 0, x - box.right);
    const dy = Math.max(box.top - y, 0, y - box.bottom);
    if (dx * dx + dy * dy < nearest) {
      nearest = dx * dx + dy * dy;
      place = { index, after: x > (box.left + box.right) / 2 };
    }
  }
  return place;
}
/** The items of toolbar rows. The first item has no line before it. */
export function rowItems(rows: readonly ToolbarRow[]): ToolbarEntry[] {
  return normalizeItems(
    rows.flatMap(({ item, lineBefore }): ToolbarEntry[] =>
      lineBefore ? [SEPARATOR, item] : [item],
    ),
  );
}

export const DEFAULT_TOOLBARS: ToolbarLayout = Object.freeze<ToolbarLayout>({
  bars: [
    {
      id: 'edit',
      visible: true,
      items: [
        'undo',
        'redo',
        SEPARATOR,
        'cut-selection',
        'copy-selection',
        'paste-selection',
        SEPARATOR,
        'select-all',
        'clear-selection',
        SEPARATOR,
        'place-marker',
        'delete-selection',
        SEPARATOR,
        'quantize-selection',
        SEPARATOR,
        'move-selection-earlier-grid',
        'move-selection-later-grid',
        SEPARATOR,
        'link-markers-all-tracks',
        'unlink-markers',
        'relink-markers',
        'toggle-shared-markers',
        SEPARATOR,
        'toggle-snap',
        'grid',
      ],
    },
    { id: 'timing', visible: true, items: ['bpm', 'shift'] },
    {
      id: 'playback',
      visible: true,
      items: [
        'toggle-recording',
        'play-pause',
        'stop',
        SEPARATOR,
        'volume',
        'rate',
        'cue',
        SEPARATOR,
        'toggle-follow-playhead',
      ],
    },
    { id: 'output', visible: false, items: ['export-all', SEPARATOR, 'clip-start', 'toggle-ff'] },
  ],
  locked: true,
  display: 'icons',
});

/** Local preference key; the value is `{ version: 1, bars, locked, display }`. */
const STORAGE_KEY = 'woslicer.toolbars';
const STORAGE_VERSION = 1;

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/**
 * Validates a stored layout once. It has each toolbar once; another set of toolbars needs a new
 * version. Unknown items become no item, as unknown commands do on a command wheel.
 */
export function parseToolbars(value: unknown): ToolbarLayout | null {
  if (!record(value) || value.version !== STORAGE_VERSION) return null;
  const { bars, locked, display } = value;
  if (!Array.isArray(bars) || typeof locked !== 'boolean' || !toolbarDisplay(display)) return null;
  const parsed: Toolbar[] = [];
  for (const bar of bars) {
    if (!record(bar) || typeof bar.visible !== 'boolean' || !Array.isArray(bar.items)) return null;
    const { id, visible, items } = bar;
    if (!toolbarId(id) || parsed.some((other) => other.id === id)) return null;
    const entries: unknown[] = items;
    parsed.push({ id, visible, items: normalizeItems(entries.filter(toolbarEntry)) });
  }
  return parsed.length === TOOLBAR_IDS.length ? { bars: parsed, locked, display } : null;
}

/** The user's toolbars: their order, items and visibility, kept in local preferences. */
export const useToolbarLayout = defineStore('toolbar-layout', () => {
  const storage = preferenceStorage();
  const layout = shallowRef<ToolbarLayout>(
    parseToolbars(storage.readJson(STORAGE_KEY)) ?? DEFAULT_TOOLBARS,
  );
  watch(layout, (value) => {
    const text = JSON.stringify({ version: STORAGE_VERSION, ...value });
    storage.write(STORAGE_KEY, value === DEFAULT_TOOLBARS ? null : text);
  });
  function changeBar(id: ToolbarId, change: (bar: Toolbar) => Toolbar): void {
    layout.value = {
      ...layout.value,
      bars: layout.value.bars.map((bar) => (bar.id === id ? change(bar) : bar)),
    };
  }
  function visible(id: ToolbarId): boolean {
    return layout.value.bars.some((bar) => bar.id === id && bar.visible);
  }
  function setVisible(id: ToolbarId, value: boolean): void {
    changeBar(id, (bar) => ({ ...bar, visible: value }));
  }
  function setItems(id: ToolbarId, items: readonly ToolbarEntry[]): void {
    changeBar(id, (bar) => ({ ...bar, items: normalizeItems(items) }));
  }
  /** Takes an item off a toolbar; customizing the toolbar adds it again. */
  function hideItem(id: ToolbarId, item: ToolbarItem): void {
    setItems(
      id,
      (layout.value.bars.find((bar) => bar.id === id)?.items ?? []).filter(
        (entry) => entry !== item,
      ),
    );
  }
  /** Moves a toolbar before another toolbar, or to the end with `null`. */
  function placeBar(id: ToolbarId, before: ToolbarId | null): void {
    const moved = layout.value.bars.find((bar) => bar.id === id);
    if (!moved || id === before) return;
    const bars = layout.value.bars.filter((bar) => bar !== moved);
    const index = bars.findIndex((bar) => bar.id === before);
    bars.splice(index < 0 ? bars.length : index, 0, moved);
    layout.value = { ...layout.value, bars };
  }
  function setLocked(locked: boolean): void {
    layout.value = { ...layout.value, locked };
  }
  function setDisplay(display: ToolbarDisplay): void {
    layout.value = { ...layout.value, display };
  }
  /** Restores the default toolbars, items, lock and display. */
  function reset(): void {
    layout.value = DEFAULT_TOOLBARS;
  }
  return {
    layout,
    visible,
    setVisible,
    setItems,
    hideItem,
    placeBar,
    setLocked,
    setDisplay,
    reset,
  };
});
