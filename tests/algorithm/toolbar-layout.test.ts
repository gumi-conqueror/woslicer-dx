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
  normalizeItems,
  parseToolbars,
  toolbarCommand,
} from '../../src/commands/toolbars';

const defaults = (id: string) => DEFAULT_TOOLBARS.bars.find((bar) => bar.id === id);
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
    const steps = Object.values(TOOLBAR_CONTROLS).flatMap((control) =>
      'steps' in control ? control.steps : [],
    );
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
  it('reads a stored layout and leaves out what this version does not know', () => {
    const stored = {
      version: 1,
      locked: false,
      display: 'text',
      bars: [
        {
          id: 'playback',
          visible: false,
          items: ['|', 'stop', 'later-command', '|', '|', 'volume', 'stop', '|'],
        },
        { id: 'later-toolbar', visible: true, items: ['undo'] },
        { id: 'edit', visible: true, items: ['recording-tap', 'undo'] },
        { id: 'edit', visible: false, items: [] },
      ],
    };
    expect(parseToolbars(stored)).toEqual({
      locked: false,
      display: 'text',
      bars: [
        { id: 'playback', visible: false, items: ['stop', '|', 'volume'] },
        { id: 'edit', visible: true, items: ['undo'] },
        // The toolbars that the stored layout does not have come last, with their defaults.
        defaults('timing'),
        defaults('output'),
      ],
    });
  });
  it('rejects data of another version or shape', () => {
    const valid = { version: 1, locked: true, display: 'icons', bars: [] };
    expect(parseToolbars(valid)).toEqual(DEFAULT_TOOLBARS);
    for (const value of [
      null,
      'junk',
      { ...valid, version: 2 },
      { ...valid, display: 'large' },
      { ...valid, locked: 'yes' },
      { ...valid, bars: {} },
      { ...valid, bars: [{ id: 'edit', visible: true }] },
      { ...valid, bars: [{ id: 'edit', visible: 1, items: [] }] },
    ])
      expect(parseToolbars(value), JSON.stringify(value)).toBeNull();
  });
});
