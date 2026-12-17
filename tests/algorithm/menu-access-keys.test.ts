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
import { message, messageEntries } from '../support/messages';

/** An access key, the message key of its label, and the command of a menu item. */
interface AccessKey {
  label: string;
  key: string;
  id?: AppCommand;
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

/** A menu path in a text, as in "Track → Relink audio". */
interface MenuPath {
  /** The message key of the text. */
  key: string;
  /** The message key of the menu. */
  menu: string;
  commands: readonly (MenuItem | null)[];
  /** The text after the arrow. */
  after: string;
}
/** The menu paths in the texts of a language, menu by menu. */
function menuPaths(language: Language): MenuPath[] {
  const texts = messageEntries(DATA[language]);
  return APPLICATION_MENU.flatMap(({ label, commands }) => {
    const path = `${message(label, language)} → `;
    return texts.flatMap(([key, text]) =>
      String(text)
        .split(path)
        .slice(1)
        .map((after) => ({ key, menu: label, commands, after })),
    );
  });
}

// Help names a command by its menu, as in "Track → Relink audio". In English, an arrow between
// spaces is always a menu path, so a text that keeps an old menu name fails here. A language that
// writes a path in another way loses it and fails too.
test('every language has the menu paths of English in the same texts', () => {
  const english = menuPaths('en');
  assert.ok(english.length > 0, 'no text has a menu path');
  const arrows = messageEntries(DATA.en).flatMap(([key, text]) =>
    String(text)
      .split(' → ')
      .slice(1)
      .map(() => key),
  );
  assert.deepEqual(english.map(({ key }) => key).sort(), arrows.sort());
  const names = (paths: MenuPath[]) => paths.map(({ key, menu }) => `${menu}: ${key}`);
  for (const language of LANGUAGES)
    assert.deepEqual(names(menuPaths(language)), names(english), language);
});

// A moved command must take its texts along, in every language.
test('a menu path in a text names a command of that menu', () => {
  for (const language of LANGUAGES) {
    const label = (id: AppCommand) => message(commandLabel(id), language).replace(/…$/, '');
    const wrong = menuPaths(language).filter(
      ({ commands, after }) =>
        !commands.some((item) => item !== null && after.startsWith(label(item.id))),
    );
    assert.deepEqual(
      wrong.map(({ key, after }) => `${key}: ${after.slice(0, 20)}`),
      [],
      `${language}: no command of the menu begins these paths`,
    );
  }
});
