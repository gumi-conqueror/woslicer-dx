import { afterEach, expect, it } from 'vitest';
import { createPinia } from 'pinia';
import { nextTick } from 'vue';
import { DEFAULT_TOOLBARS, useToolbarLayout } from '../../src/commands/toolbars';

afterEach(() => localStorage.clear());

it('keeps changed toolbars on this device and forgets them when restored to defaults', async () => {
  const toolbars = useToolbarLayout(createPinia());
  toolbars.setVisible('output', true);
  toolbars.hideItem('edit', 'quantize-selection');
  toolbars.placeBar('playback', 'edit');
  toolbars.setLocked(false);
  toolbars.setDisplay('icons-text');
  await nextTick();
  expect(JSON.parse(localStorage.getItem('woslicer.toolbars') ?? 'null')).toMatchObject({
    version: 1,
  });
  // A new app start reads the stored layout.
  const reopened = useToolbarLayout(createPinia());
  expect(reopened.layout.bars.map((bar) => bar.id)).toEqual([
    'playback',
    'edit',
    'timing',
    'output',
  ]);
  expect(reopened.visible('output')).toBe(true);
  // The hidden item was alone between two separators, so one of them goes too.
  expect(reopened.layout.bars[1]?.items.slice(10, 14)).toEqual([
    'place-marker',
    'delete-selection',
    '|',
    'move-selection-earlier-grid',
  ]);
  expect(reopened.layout.locked).toBe(false);
  expect(reopened.layout.display).toBe('icons-text');
  reopened.reset();
  await nextTick();
  expect(reopened.layout).toEqual(DEFAULT_TOOLBARS);
  expect(localStorage.getItem('woslicer.toolbars')).toBeNull();
});
