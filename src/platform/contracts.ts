import type { StreamFormat } from '../audio/decode';

export type FileKind = 'audio' | 'wos' | 'wosdx' | 'midi' | 'bmh';
export type ColorMode = 'light' | 'dark';
/** Window corners of the desktop app; a browser page has no window of its own. */
export type WindowCorners = 'round' | 'square';
/** Icons of the app window. Retro is a beveled device in the style of the classic theme. */
export const APP_ICONS = ['standard', 'retro'] as const;
export type AppIcon = (typeof APP_ICONS)[number];

export interface OpenedFile {
  name: string;
  bytes: Uint8Array;
  /** A host-owned reference for reopening; browser drops have no durable reference. */
  reference: string | null;
  /** Absolute native path. Browser file inputs cannot provide this value. */
  absolutePath?: string;
}

/**
 * A file that the user chose, now or earlier, and that the page did not read yet. The
 * desktop host hashes and decodes granted audio itself, so the page reads audio only
 * for its own decoder.
 */
export interface ChosenFile {
  name: string;
  /** A host-owned reference for reopening; browser files have none. */
  reference: string | null;
  /** Absolute native path. Browser files cannot provide this value. */
  absolutePath?: string;
  /** Reads the file. */
  open(): Promise<OpenedFile>;
}
/** The SHA-256 digest of a file in lowercase hexadecimal, and the length of the file in bytes. */
export interface FileDigest {
  sha256: string;
  byteLength: number;
}
/** Receivers of file drops on the window. */
export interface DropHandlers {
  /** Files hover over the window, or stop hovering. */
  active: (value: boolean) => void;
  dropped: (files: ChosenFile[]) => void;
}

export interface OutputFile {
  name: string;
  bytes: Uint8Array;
}

/** A decode that the host runs. Its messages arrive in order: the format, then the samples. */
export interface NativeDecode {
  /** Settles after the last message, or rejects when the host fails or the decode is cancelled. */
  finished: Promise<void>;
  /** Stops the decode; nothing happens once it finished. */
  cancel(): void;
}
/** The format of a native decode, then chunks of interleaved samples in −1…1. */
export type NativeDecodeMessage = StreamFormat | Float32Array;

export interface BuildIdentity {
  name: string;
  version: string;
  commit: string;
  dirty: boolean;
  builtAt: string;
  repositoryUrl: string | null;
}

/** System capabilities only. Audio processing and editing belong to the application. */
export interface Platform {
  readonly kind: 'browser' | 'tauri';
  /** Picks one file and reads it. `chooseAudio` picks audio. */
  openFile(kind: Exclude<FileKind, 'audio'>): Promise<OpenedFile | null>;
  /**
   * Picks audio files without reading them: one, or several with `multiple`. An empty
   * list means the user cancelled.
   */
  chooseAudio(multiple: boolean): Promise<ChosenFile[]>;
  /** The audio file of a reference that the host granted earlier. */
  reopenFile(reference: string): Promise<ChosenFile>;
  /** Decodes a granted audio file in the host. The browser has no native decoder. */
  decodeAudio?: (
    reference: string,
    receive: (message: NativeDecodeMessage) => void,
  ) => NativeDecode;
  /** Reads a granted file in the host and returns its digest. The browser has no host. */
  hashFile?: (reference: string) => Promise<FileDigest>;
  /** Reports files dropped on the window until the returned function stops it. */
  watchDrops(handlers: DropHandlers): () => void;
  /** Resolve media from a host-authorized project, never from a renderer-supplied path. */
  openProjectMedia(projectReference: string, mediaId: string): Promise<ChosenFile | null>;
  saveFile(
    kind: Exclude<FileKind, 'audio'> | 'wav',
    name: string,
    bytes: Uint8Array,
  ): Promise<boolean>;
  /** Select a destination before consuming files. Null means the user cancelled. */
  exportFiles(files: AsyncIterable<OutputFile>, archiveName: string): Promise<number | null>;
  readClipboard(): Promise<string>;
  writeClipboard(text: string): Promise<void>;
  readSession(): Promise<unknown>;
  writeSession(snapshot: unknown): Promise<void>;
  clearSession(): Promise<void>;
  setTheme(mode: ColorMode, corners: WindowCorners): Promise<void>;
  /** Shows the icon on the desktop window and its taskbar button, or on the browser tab. */
  setAppIcon(icon: AppIcon): Promise<void>;
}
