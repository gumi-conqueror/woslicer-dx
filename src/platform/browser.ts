import { Zip, ZipPassThrough } from 'fflate';
import { fileNameKey, isPortableFileName } from './file-names';
import {
  byteLimitText,
  isProjectFileName,
  MEDIA_FILE_MAX_BYTES,
  PROJECT_EXTENSION,
  PROJECT_FILE_MAX_BYTES,
} from '../project/schema';
import type { AppIcon, FileKind, OpenedFile, OutputFile, Platform, ChosenFile } from './contracts';
import { AUDIO_EXTENSIONS } from '../core/audio-formats';
import standardSvg from '../../src-tauri/icons/app.svg';
import standardIco from '../../src-tauri/icons/icon.ico';
import retro16 from '../../src-tauri/icons/retro/icon-16.png';
import retro24 from '../../src-tauri/icons/retro/icon-24.png';
import retro32 from '../../src-tauri/icons/retro/icon-32.png';

const SESSION_KEY = 'woslicer.vue.session.v2';
const CHUNK_BYTES = 1024 * 1024;
const DOWNLOAD_LIMIT = 256 * 1024 * 1024;
/** The icon links of the browser tab. The page itself links no icon. */
const TAB_ICONS: Record<AppIcon, readonly { href: string; type: string; sizes?: string }[]> = {
  standard: [
    { href: standardSvg, type: 'image/svg+xml' },
    { href: standardIco, type: 'image/x-icon', sizes: '16x16 24x24 32x32 48x48 64x64 256x256' },
  ],
  retro: [
    { href: retro16, type: 'image/png', sizes: '16x16' },
    { href: retro24, type: 'image/png', sizes: '24x24' },
    { href: retro32, type: 'image/png', sizes: '32x32' },
  ],
};
/**
 * The extensions of each file kind. The native host repeats them in src-tauri/src/files.rs;
 * scripts/native-consistency.test.mjs checks that the lists agree.
 */
const extensions: Record<FileKind, string> = {
  audio: AUDIO_EXTENSIONS.map((extension) => `.${extension}`).join(','),
  wos: '.wos',
  wosdx: PROJECT_EXTENSION,
  midi: '.mid,.midi',
  bmh: '.bmh',
};

function accepts(kind: FileKind, file: File): boolean {
  const name = file.name.toLowerCase();
  return extensions[kind].split(',').some((extension) => name.endsWith(extension));
}

function pickFiles(accept: string, multiple = false): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.hidden = true;
    const finish = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => finish(Array.from(input.files ?? [])), { once: true });
    input.addEventListener('cancel', () => finish([]), { once: true });
    document.body.append(input);
    input.click();
  });
}
/** A browser file that is read only when it is opened, within the size limits. */
function chosenFile(file: File): ChosenFile {
  return {
    name: file.name,
    reference: null,
    async open(): Promise<OpenedFile> {
      const limit = isProjectFileName(file.name) ? PROJECT_FILE_MAX_BYTES : MEDIA_FILE_MAX_BYTES;
      if (file.size > limit) throw new Error(`File exceeds ${byteLimitText(limit)}`);
      return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()), reference: null };
    },
  };
}

interface Destination {
  write(bytes: Uint8Array): Promise<void>;
  close(): Promise<void>;
  abort(): Promise<void>;
}

function outputName(name: string): string {
  if (!isPortableFileName(name)) throw new Error('Output must have a plain, portable file name');
  return name;
}

/**
 * The save picker of the File System Access API, which lib.dom does not declare.
 * Its writable file stream is used as a `Destination`: the lib.dom type of the stream
 * rejects the `Uint8Array<ArrayBufferLike>` chunks that are written here.
 * Browsers without the picker never reach this path.
 */
interface SaveFilePickerHost {
  showSaveFilePicker(options: {
    suggestedName?: string;
  }): Promise<{ createWritable(): Promise<Destination> }>;
}

function hasSaveFilePicker(target: object): target is SaveFilePickerHost {
  return 'showSaveFilePicker' in target && typeof target.showSaveFilePicker === 'function';
}

async function chooseDestination(name: string, mime: string): Promise<Destination | null> {
  outputName(name);
  if (hasSaveFilePicker(window)) {
    try {
      const handle = await window.showSaveFilePicker({ suggestedName: name });
      return await handle.createWritable();
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return null;
      throw error;
    }
  }
  // Browsers without writable file handles can only initiate a download. Ask before
  // consuming the iterator, and bound the Blob fallback rather than growing forever.
  if (!window.confirm(`Download ${name}?`)) return null;
  const parts: BlobPart[] = [];
  let size = 0;
  return {
    write(bytes) {
      size += bytes.byteLength;
      if (size > DOWNLOAD_LIMIT)
        return Promise.reject(
          new Error(
            `This browser limits downloads to ${byteLimitText(DOWNLOAD_LIMIT)}; use the desktop app for larger exports`,
          ),
        );
      parts.push(new Uint8Array(bytes));
      return Promise.resolve();
    },
    close() {
      const url = URL.createObjectURL(new Blob(parts, { type: mime }));
      parts.length = 0;
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      document.body.append(link);
      try {
        link.click();
      } finally {
        link.remove();
        // The browser must have time to acquire the Blob before revocation.
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      }
      return Promise.resolve();
    },
    abort() {
      parts.length = 0;
      return Promise.resolve();
    },
  };
}

async function exportZip(
  files: AsyncIterable<OutputFile>,
  destination: Destination,
): Promise<number> {
  let pending: Uint8Array[] = [];
  const zip = new Zip((error, bytes) => {
    if (error) throw error;
    pending.push(bytes);
  });
  const flush = async () => {
    const batch = pending;
    pending = [];
    for (const bytes of batch) await destination.write(bytes);
  };
  const names = new Set<string>();
  let total = 0;
  try {
    for await (const file of files) {
      outputName(file.name);
      const name = fileNameKey(file.name);
      if (names.has(name)) throw new Error('Duplicate export file name');
      if (names.size >= 65_534 || total + file.bytes.length > MEDIA_FILE_MAX_BYTES)
        throw new Error('ZIP export exceeds the supported size');
      names.add(name);
      total += file.bytes.length;
      const entry = new ZipPassThrough(file.name);
      zip.add(entry);
      for (let offset = 0; offset < file.bytes.length; offset += CHUNK_BYTES) {
        entry.push(file.bytes.subarray(offset, offset + CHUNK_BYTES));
        await flush();
      }
      entry.push(new Uint8Array(), true);
      await flush();
    }
    zip.end();
    await flush();
    await destination.close();
    return names.size;
  } catch (error) {
    zip.terminate();
    await destination.abort();
    throw error;
  }
}

export function createBrowserPlatform(): Platform {
  return {
    kind: 'browser',
    async openFile(kind): Promise<OpenedFile | null> {
      const [file] = await pickFiles(extensions[kind]);
      if (!file) return null;
      if (!accepts(kind, file)) throw new Error('Unsupported file extension');
      return chosenFile(file).open();
    },
    async chooseAudio(multiple) {
      const files = await pickFiles(extensions.audio, multiple);
      const audio = files.filter((file) => accepts('audio', file));
      // One picked file must be audio; of several, the other files are left out.
      if (!multiple && audio.length < files.length) throw new Error('Unsupported file extension');
      return audio.map(chosenFile);
    },
    watchDrops({ active, dropped }) {
      const files = (event: DragEvent) =>
        Array.from(event.dataTransfer?.types ?? []).includes('Files');
      // Enter and leave also fire between child elements; count them to know when files leave the page.
      let depth = 0;
      const enter = (event: DragEvent) => {
        if (!files(event)) return;
        event.preventDefault();
        depth++;
        active(true);
      };
      const over = (event: DragEvent) => {
        if (files(event)) event.preventDefault();
      };
      const leave = (event: DragEvent) => {
        if (!files(event)) return;
        depth = Math.max(0, depth - 1);
        if (!depth) active(false);
      };
      const drop = (event: DragEvent) => {
        if (!files(event)) return;
        event.preventDefault();
        depth = 0;
        active(false);
        dropped(Array.from(event.dataTransfer?.files ?? [], chosenFile));
      };
      window.addEventListener('dragenter', enter);
      window.addEventListener('dragover', over);
      window.addEventListener('dragleave', leave);
      window.addEventListener('drop', drop);
      return () => {
        window.removeEventListener('dragenter', enter);
        window.removeEventListener('dragover', over);
        window.removeEventListener('dragleave', leave);
        window.removeEventListener('drop', drop);
      };
    },
    openProjectMedia() {
      return Promise.resolve(null);
    },
    reopenFile() {
      return Promise.reject(
        new Error('Browser files must be selected again after reopening the app'),
      );
    },
    async saveFile(_kind, name, bytes) {
      const destination = await chooseDestination(name, 'application/octet-stream');
      if (!destination) return false;
      try {
        for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES)
          await destination.write(bytes.subarray(offset, offset + CHUNK_BYTES));
        await destination.close();
        return true;
      } catch (error) {
        await destination.abort();
        throw error;
      }
    },
    async exportFiles(files, archiveName) {
      const name = archiveName.toLowerCase().endsWith('.zip') ? archiveName : `${archiveName}.zip`;
      const destination = await chooseDestination(name, 'application/zip');
      return destination === null ? null : exportZip(files, destination);
    },
    async readClipboard() {
      return navigator.clipboard.readText();
    },
    async writeClipboard(text) {
      await navigator.clipboard.writeText(text);
    },
    readSession(): Promise<unknown> {
      // Sync body work must surface as a rejected promise, so run it inside the executor.
      return new Promise((resolve) => {
        const value = localStorage.getItem(SESSION_KEY);
        const parsed: unknown = value === null ? null : JSON.parse(value);
        resolve(parsed);
      });
    },
    writeSession(snapshot) {
      return new Promise<void>((resolve) => {
        const value = JSON.stringify(snapshot);
        if (value === undefined) throw new Error('Session must be JSON data');
        localStorage.setItem(SESSION_KEY, value);
        resolve();
      });
    },
    clearSession() {
      localStorage.removeItem(SESSION_KEY);
      return Promise.resolve();
    },
    setTheme(mode) {
      document.documentElement.style.colorScheme = mode;
      return Promise.resolve();
    },
    setAppIcon(icon) {
      for (const link of document.head.querySelectorAll('link[rel="icon"]')) link.remove();
      for (const { href, type, sizes } of TAB_ICONS[icon]) {
        const link = document.createElement('link');
        link.rel = 'icon';
        link.type = type;
        if (sizes) link.setAttribute('sizes', sizes);
        link.href = href;
        document.head.append(link);
      }
      return Promise.resolve();
    },
  };
}
