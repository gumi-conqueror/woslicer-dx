import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DATA } from '../../src/i18n/generated.js';
import { commandLabel, commandOnPlatform, type AppCommand } from '../../src/commands/commands';
import {
  APPLICATION_MENU,
  HIDE_TOOLBAR_ITEM,
  TOOLBAR_MENU,
  TRACK_MENU,
  type MenuItem,
} from '../../src/commands/menu';

/** An access key, the message key of its label, and the command of a menu item. */
interface AccessKey {
  label: string;
  key: string;
  id?: AppCommand;
}

/** The English text of a message key such as `menu.project`. */
function english(key: string): string {
  let node: unknown = DATA.en;
  for (const part of key.split('.'))
    node = typeof node === 'object' && node !== null ? Reflect.get(node, part) : undefined;
  assert.equal(typeof node, 'string', key);
  return String(node);
}

const keysOf = (entries: readonly (MenuItem | null)[]): AccessKey[] =>
  entries
    .filter((entry) => entry !== null)
    .map((item) => ({ label: commandLabel(item.id), key: item.mnemonic, id: item.id }));

// MnemonicLabel.vue underlines the access key in the English label. One key chooses one item,
// so the keys of a menu differ on each platform.
test('each menu has access keys from the English labels, different in the menu', () => {
  const menus: { name: string; keys: AccessKey[] }[] = [
    {
      name: 'the menu bar',
      keys: APPLICATION_MENU.map((group) => ({ label: group.label, key: group.mnemonic })),
    },
    ...APPLICATION_MENU.map((group) => ({ name: group.label, keys: keysOf(group.commands) })),
    { name: 'the track menu', keys: keysOf(TRACK_MENU) },
    {
      name: 'the toolbar menu',
      keys: [
        { label: HIDE_TOOLBAR_ITEM.label, key: HIDE_TOOLBAR_ITEM.mnemonic },
        ...keysOf(TOOLBAR_MENU),
      ],
    },
  ];
  for (const platform of ['desktop', 'web'] as const)
    for (const menu of menus) {
      const keys = menu.keys.filter((item) => !item.id || commandOnPlatform(item.id, platform));
      for (const { label, key } of keys)
        assert.ok(english(label).toLowerCase().includes(key), `${label} has no ${key}`);
      const letters = keys.map((item) => item.key).join('');
      assert.equal(new Set(letters).size, letters.length, `${menu.name}, ${platform}: ${letters}`);
    }
});
