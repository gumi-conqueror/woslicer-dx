import { test } from 'vitest';
import assert from 'node:assert/strict';
import { DATA } from '../../src/i18n/generated.js';
import { LANGUAGES, type Language } from '../../src/core/language.js';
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

/** The text of a message key such as `menu.project`, in English unless a language is given. */
function message(key: string, language: Language = 'en'): string {
  let node: unknown = DATA[language];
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
        assert.ok(message(label).toLowerCase().includes(key), `${label} has no ${key}`);
      const letters = keys.map((item) => item.key).join('');
      assert.equal(new Set(letters).size, letters.length, `${menu.name}, ${platform}: ${letters}`);
    }
});

/** Every text of a dictionary with its message key. */
function texts(value: unknown, key = ''): [string, string][] {
  if (typeof value === 'string') return [[key, value]];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([part, child]) =>
    texts(child, key ? `${key}.${part}` : part),
  );
}

// Help names a command by its menu, as in "Track → Relink audio". A moved command must take its
// texts along, in every language.
test('a menu path in a text names a command of that menu', () => {
  for (const language of LANGUAGES)
    for (const menu of APPLICATION_MENU) {
      const path = `${message(menu.label, language)} → `;
      const commands = menu.commands.flatMap((item) =>
        item ? [message(commandLabel(item.id), language).replace(/…$/, '')] : [],
      );
      for (const [key, text] of texts(DATA[language]))
        for (const after of text.split(path).slice(1))
          assert.ok(
            commands.some((command) => after.startsWith(command)),
            `${language} ${key}: no command of this menu begins "${path}${after.slice(0, 20)}"`,
          );
    }
});
