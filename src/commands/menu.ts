import type { AppCommand } from './commands';

/**
 * A command in a menu with its access key: a letter of its English label, different from the
 * other letters of the menu. tests/algorithm/menu-access-keys.test.ts checks this.
 */
export interface MenuItem {
  id: AppCommand;
  mnemonic: string;
}

/** A menu entry that is not a command, such as an action on the item under the pointer. */
export interface MenuAction {
  /** Message key of the label. */
  label: string;
  mnemonic: string;
}

interface MenuGroup {
  label: string;
  mnemonic: string;
  /** `null` draws a line between groups of commands. */
  commands: readonly (MenuItem | null)[];
}

/** Menu structure: groups, order and mnemonics. Labels and availability come from the commands. */
export const APPLICATION_MENU = [
  {
    label: 'menu.project',
    mnemonic: 'p',
    commands: [
      { id: 'open-audio', mnemonic: 'a' },
      { id: 'open-project', mnemonic: 'o' },
      { id: 'save-project', mnemonic: 's' },
      null,
      { id: 'new-project-wos', mnemonic: 'n' },
      { id: 'import-wos', mnemonic: 'i' },
      { id: 'export-wos', mnemonic: 'w' },
      null,
      // As in woslicerIII, the BMSE clipboard exchange sits beside the .wos exchange.
      { id: 'copy-bmse', mnemonic: 'b' },
      { id: 'paste-bmse', mnemonic: 'p' },
      null,
      { id: 'export-slice', mnemonic: 'e' },
      { id: 'export-all', mnemonic: 'x' },
      null,
      { id: 'close-project', mnemonic: 'c' },
    ],
  },
  {
    label: 'menu.edit',
    mnemonic: 'e',
    commands: [
      { id: 'undo', mnemonic: 'u' },
      { id: 'redo', mnemonic: 'r' },
      null,
      { id: 'cut-selection', mnemonic: 't' },
      { id: 'copy-selection', mnemonic: 'c' },
      { id: 'paste-selection', mnemonic: 'p' },
      { id: 'delete-selection', mnemonic: 'd' },
      null,
      { id: 'measure-cut', mnemonic: 'o' },
      { id: 'measure-copy', mnemonic: 'm' },
      { id: 'measure-paste', mnemonic: 's' },
      null,
      { id: 'select-all', mnemonic: 'a' },
      { id: 'quantize-selection', mnemonic: 'q' },
      { id: 'clear-markers', mnemonic: 'e' },
      null,
      { id: 'link-markers-all-tracks', mnemonic: 'l' },
      { id: 'unlink-markers', mnemonic: 'k' },
      { id: 'relink-markers', mnemonic: 'i' },
      { id: 'toggle-shared-markers', mnemonic: 'h' },
    ],
  },
  {
    label: 'menu.track',
    mnemonic: 'k',
    commands: [
      { id: 'add-track', mnemonic: 'a' },
      { id: 'rename-track', mnemonic: 'r' },
      { id: 'remove-track', mnemonic: 'v' },
      null,
      { id: 'move-track-up', mnemonic: 'u' },
      { id: 'move-track-down', mnemonic: 'd' },
      null,
      { id: 'previous-track', mnemonic: 'p' },
      { id: 'next-track', mnemonic: 'n' },
      null,
      { id: 'toggle-track-mute', mnemonic: 'm' },
      { id: 'toggle-track-solo', mnemonic: 's' },
      { id: 'toggle-track-collapse', mnemonic: 'c' },
      null,
      { id: 'toggle-track-enabled', mnemonic: 'o' },
      { id: 'relink-audio', mnemonic: 'l' },
    ],
  },
  {
    label: 'menu.view',
    mnemonic: 'v',
    commands: [
      { id: 'zoom-in', mnemonic: 'i' },
      { id: 'zoom-out', mnemonic: 'o' },
      { id: 'zoom-fit', mnemonic: 'w' },
      null,
      { id: 'toggle-snap', mnemonic: 's' },
      { id: 'toggle-follow-playhead', mnemonic: 'f' },
      null,
      { id: 'toggle-toolbar-edit', mnemonic: 'e' },
      { id: 'toggle-toolbar-timing', mnemonic: 't' },
      { id: 'toggle-toolbar-playback', mnemonic: 'p' },
      { id: 'toggle-toolbar-output', mnemonic: 'u' },
      { id: 'lock-toolbars', mnemonic: 'l' },
      { id: 'customize-toolbars', mnemonic: 'c' },
    ],
  },
  {
    label: 'menu.tools',
    mnemonic: 't',
    commands: [
      { id: 'toggle-recording', mnemonic: 'r' },
      null,
      { id: 'connect-yuancon', mnemonic: 'y' },
      { id: 'calibrate', mnemonic: 'c' },
      { id: 'input-settings', mnemonic: 's' },
    ],
  },
  {
    label: 'menu.help',
    mnemonic: 'h',
    commands: [
      { id: 'help', mnemonic: 'g' },
      null,
      // Only one of the two data commands exists on a platform.
      { id: 'troubleshoot', mnemonic: 't' },
      { id: 'open-data-folder', mnemonic: 'd' },
      { id: 'data-location', mnemonic: 'd' },
      null,
      { id: 'about', mnemonic: 'a' },
    ],
  },
] as const satisfies readonly MenuGroup[];

/** The context menu of a track row; `null` draws a line between groups. */
export const TRACK_MENU = [
  { id: 'add-track', mnemonic: 'a' },
  { id: 'rename-track', mnemonic: 'r' },
  { id: 'remove-track', mnemonic: 'v' },
  null,
  { id: 'move-track-up', mnemonic: 'u' },
  { id: 'move-track-down', mnemonic: 'd' },
  null,
  { id: 'toggle-track-mute', mnemonic: 'm' },
  { id: 'toggle-track-solo', mnemonic: 's' },
  { id: 'toggle-track-collapse', mnemonic: 'c' },
  null,
  { id: 'toggle-track-enabled', mnemonic: 'n' },
  { id: 'open-audio', mnemonic: 'o' },
  { id: 'relink-audio', mnemonic: 'l' },
  null,
  { id: 'export-all', mnemonic: 'x' },
  null,
  { id: 'link-markers-all-tracks', mnemonic: 't' },
  { id: 'unlink-markers', mnemonic: 'k' },
  { id: 'relink-markers', mnemonic: 'i' },
] as const satisfies readonly (MenuItem | null)[];

/** The context menu of the toolbar area; `null` draws a line between groups. */
export const TOOLBAR_MENU = [
  { id: 'toggle-toolbar-edit', mnemonic: 'e' },
  { id: 'toggle-toolbar-timing', mnemonic: 't' },
  { id: 'toggle-toolbar-playback', mnemonic: 'p' },
  { id: 'toggle-toolbar-output', mnemonic: 'u' },
  null,
  { id: 'lock-toolbars', mnemonic: 'l' },
  { id: 'customize-toolbars', mnemonic: 'c' },
  { id: 'reset-toolbars', mnemonic: 'r' },
] as const satisfies readonly (MenuItem | null)[];
/** The first entry of the toolbar menu on a toolbar item: it takes the item off the toolbar. */
export const HIDE_TOOLBAR_ITEM = {
  label: 'toolbar.hideItem',
  mnemonic: 'h',
} as const satisfies MenuAction;
