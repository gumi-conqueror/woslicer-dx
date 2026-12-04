import type { StreamFormat } from '../audio/decode';

export type FileKind = 'audio' | 'wos' | 'wosdx' | 'midi' | 'bmh';
export type ColorMode = 'light' | 'dark';
/** Window corners of the desktop app; a browser page has no window of its own. */
export type WindowCorners = 'round' | 'square';

export interface OpenedFile {
  name: string;
  bytes: Uint8Array;
  /** A host-owned reference for reopening; browser drops have no durable reference. */
  reference: string | null;
  /** Absolute native path. Browser file inputs cannot provide this value. */
  absolutePath?: string;
}

/** A file the user dropped or picked: its name, and a reader that loads it when its turn comes. */
export interface ChosenFile {
  name: string;
  open(): Promise<OpenedFile>;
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
  openFile(kind: FileKind): Promise<OpenedFile | null>;
  /** Picks several files at once; an empty list means the user cancelled. */
  openFiles(kind: FileKind): Promise<ChosenFile[]>;
  reopenFile(reference: string): Promise<OpenedFile>;
  /** Decodes a granted audio file in the host. The browser has no native decoder. */
  decodeAudio?: (
    reference: string,
    receive: (message: NativeDecodeMessage) => void,
  ) => NativeDecode;
  /** Reports files dropped on the window until the returned function stops it. */
  watchDrops(handlers: DropHandlers): () => void;
  /** Resolve media from a host-authorized project, never from a renderer-supplied path. */
  openProjectMedia(projectReference: string, mediaId: string): Promise<OpenedFile | null>;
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
}
