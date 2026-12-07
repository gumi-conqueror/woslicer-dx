import { describe, expect, it } from 'vitest';
import { APP_COMMANDS } from '../../src/commands/commands';
import { DATA } from '../../src/i18n/generated';
import {
  CONTROLS,
  DEFAULT_TOOLBARS,
  TOOLBAR_CONTROLS,
  TOOLBAR_IDS,
  TOOLBAR_MENUS,
  TOOLBAR_TEXT,
  controlSteps,
  dropPlace,
  normalizeItems,
  parseToolbars,
  rowItems,
  toolbarCommand,
  toolbarRows,
  type ToolbarRow,
} from '../../src/commands/toolbars';

/** The English text of a dotted message key, such as `chrome.snap`. */
function message(path: string): unknown {
  let node: unknown = DATA.en;
  for (const part of path.split('.'))
    node =
      typeof node === 'object' && node !== null
        ? Object.entries(node).find(([key]) => key === part)?.[1]
        : undefined;
  return node;
}

describe('toolbar catalog', () => {
  it('has each toolbar once, and stores and reads the defaults unchanged', () => {
    expect(DEFAULT_TOOLBARS.bars.map((bar) => bar.id)).toEqual(TOOLBAR_IDS);
    for (const bar of DEFAULT_TOOLBARS.bars)
      expect(normalizeItems(bar.items), bar.id).toEqual(bar.items);
    const stored: unknown = JSON.parse(JSON.stringify({ version: 1, ...DEFAULT_TOOLBARS }));
    expect(parseToolbars(stored)).toEqual(DEFAULT_TOOLBARS);
  });
  it('has a text for each toolbar, value control and short button label', () => {
    const keys = [
      ...TOOLBAR_IDS.map((id) => `toolbar.${id}`),
      ...Object.values(TOOLBAR_CONTROLS).map((control) => control.label),
      ...Object.values(TOOLBAR_TEXT),
    ];
    for (const key of keys) expect(typeof message(key), key).toBe('string');
  });
  it('gives the value controls ids that no command has', () => {
    for (const control of CONTROLS) expect(APP_COMMANDS).not.toContain(control);
  });
  it('lists only commands that a toolbar can hold in the controls and the button lists', () => {
    const steps = CONTROLS.flatMap(controlSteps);
    const menus = Object.values(TOOLBAR_MENUS).flatMap((menu) => (menu === 'history' ? [] : menu));
    for (const command of [...steps, ...menus]) expect(toolbarCommand(command), command).toBe(true);
    // A recording tap needs the pressed keys, so no button can run it.
    expect(toolbarCommand('recording-tap')).toBe(false);
  });
});

describe('toolbar items', () => {
  it('keeps separators only between items and each item once', () => {
    expect(normalizeItems(['|', 'undo', '|', '|', 'redo', 'undo', '|'])).toEqual([
      'undo',
      '|',
      'redo',
    ]);
    expect(normalizeItems(['|', '|'])).toEqual([]);
  });
});

describe('stored toolbar layouts', () => {
  it('drops a dragged toolbar beside the toolbar nearest to the pointer', () => {
    const boxes = [
      { left: 0, top: 0, right: 600, bottom: 30 },
      { left: 0, top: 32, right: 200, bottom: 62 },
      { left: 212, top: 32, right: 700, bottom: 62 },
    ];
    // On the left half of a toolbar it lands before it, on the right half after it.
    expect(dropPlace(boxes, 100, 15)).toEqual({ index: 0, after: false });
    expect(dropPlace(boxes, 500, 15)).toEqual({ index: 0, after: true });
    // In a gap or past the end of a row, the nearest toolbar counts; above the rows, too.
    expect(dropPlace(boxes, 204, 45)).toEqual({ index: 1, after: true });
    expect(dropPlace(boxes, 900, 50)).toEqual({ index: 2, after: true });
    expect(dropPlace(boxes, 200, -20)).toEqual({ index: 0, after: false });
    expect(dropPlace([], 0, 0)).toBeNull();
  });
  it('lists the items of a toolbar as rows with the line before each item', () => {
    const items = ['undo', 'redo', '|', 'stop', '|', 'grid'] as const;
    const rows: ToolbarRow[] = [
      { item: 'undo', lineBefore: false },
      { item: 'redo', lineBefore: false },
      { item: 'stop', lineBefore: true },
      { item: 'grid', lineBefore: true },
    ];
    expect(toolbarRows(items)).toEqual(rows);
    expect(rowItems(rows)).toEqual(items);
    // The first item has no line before it, also after a move.
    expect(rowItems([rows[2], rows[0], rows[1]].filter((row) => row !== undefined))).toEqual([
      'stop',
      'undo',
      'redo',
    ]);
    expect(toolbarRows(['|', 'stop'])).toEqual([{ item: 'stop', lineBefore: false }]);
  });
  it('reads a stored layout and leaves out the items that this version does not know', () => {
    const bars = [
      {
        id: 'playback',
        visible: false,
        items: ['|', 'stop', 'later-command', '|', '|', 'volume', 'stop', '|'],
      },
      { id: 'edit', visible: true, items: ['recording-tap', 'undo'] },
      { id: 'output', visible: true, items: [] },
      { id: 'timing', visible: true, items: ['bpm'] },
    ];
    expect(parseToolbars({ version: 1, locked: false, display: 'text', bars })).toEqual({
      locked: false,
      display: 'text',
      bars: [
        { id: 'playback', visible: false, items: ['stop', '|', 'volume'] },
        { id: 'edit', visible: true, items: ['undo'] },
        { id: 'output', visible: true, items: [] },
        { id: 'timing', visible: true, items: ['bpm'] },
      ],
    });
  });
  it('rejects data of another version or shape, or another set of toolbars', () => {
    const valid = { version: 1, ...DEFAULT_TOOLBARS };
    const [edit, ...others] = DEFAULT_TOOLBARS.bars;
    for (const value of [
      null,
      'junk',
      { ...valid, version: 2 },
      { ...valid, display: 'large' },
      { ...valid, locked: 'yes' },
      { ...valid, bars: {} },
      { ...valid, bars: others },
      { ...valid, bars: [...others, others[0]] },
      { ...valid, bars: [...others, { ...edit, id: 'later-toolbar' }] },
      { ...valid, bars: [...others, { id: 'edit', visible: true }] },
      { ...valid, bars: [...others, { ...edit, visible: 1 }] },
    ])
      expect(parseToolbars(value), JSON.stringify(value)).toBeNull();
  });
});
