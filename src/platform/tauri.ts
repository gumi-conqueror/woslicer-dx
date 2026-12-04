import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { z } from 'zod';
import { MEDIA_FILE_MAX_BYTES } from '../project/schema';
import type { ChosenFile, OpenedFile, Platform } from './contracts';
import type { AboutLink } from './about-links';

const CHUNK_BYTES = 1024 * 1024;
/** A granted file as the host describes it. The host also applies the smaller limit of project files. */
const hostFileSchema = z.object({
  name: z.string(),
  reference: z.string().min(1),
  absolutePath: z.string().min(1),
  size: z.number().int().min(0).max(MEDIA_FILE_MAX_BYTES),
});

function reference(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error('Invalid host reference');
  return value;
}

async function readOpened(value: unknown): Promise<OpenedFile> {
  const parsed = hostFileSchema.safeParse(value);
  if (!parsed.success) throw new Error('Invalid host file descriptor');
  const file = parsed.data;
  const bytes = new Uint8Array(file.size);
  for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
    const length = Math.min(CHUNK_BYTES, bytes.length - offset);
    const raw: unknown = await invoke('read_file_chunk', {
      reference: file.reference,
      offset,
      length,
    });
    if (!(raw instanceof ArrayBuffer) || raw.byteLength !== length)
      throw new Error('Incomplete binary file transfer');
    bytes.set(new Uint8Array(raw), offset);
  }
  return { name: file.name, reference: file.reference, absolutePath: file.absolutePath, bytes };
}

async function writeBytes(id: string, bytes: Uint8Array): Promise<void> {
  try {
    for (let offset = 0; offset < bytes.length; offset += CHUNK_BYTES) {
      await invoke('write_chunk', bytes.subarray(offset, offset + CHUNK_BYTES), {
        headers: { 'x-write-id': id },
      });
    }
    await invoke('finish_write', { id });
  } catch (error) {
    await invoke('cancel_write', { id });
    throw error;
  }
}

/** A file that the host granted, read only when it is opened. */
function chosenFile(value: unknown): ChosenFile {
  const name =
    typeof value === 'object' && value !== null && 'name' in value && typeof value.name === 'string'
      ? value.name
      : '';
  return { name, open: () => readOpened(value) };
}

export function createTauriPlatform(): Platform {
  return {
    kind: 'tauri',
    async openFile(kind) {
      const value: unknown = await invoke('open_file', { kind });
      return value === null ? null : readOpened(value);
    },
    async openFiles(kind) {
      const value: unknown = await invoke('open_files', { kind });
      return Array.isArray(value) ? value.map(chosenFile) : [];
    },
    async reopenFile(id) {
      return readOpened(await invoke<unknown>('reopen_file', { reference: id }));
    },
    watchDrops({ active, dropped }) {
      const stops = [
        listen<unknown>('drop-active', (event) => active(event.payload === true)),
        listen<unknown>('files-dropped', (event) => {
          if (!Array.isArray(event.payload)) return;
          dropped(event.payload.map(chosenFile));
        }),
      ];
      return () => {
        for (const stop of stops) void stop.then((unlisten) => unlisten());
      };
    },
    async openProjectMedia(projectReference, mediaId) {
      const value: unknown = await invoke('open_project_media', { projectReference, mediaId });
      return value === null ? null : readOpened(value);
    },
    async saveFile(kind, name, bytes) {
      const id: unknown = await invoke('prepare_save', { kind, name, size: bytes.byteLength });
      if (id === null) return false;
      await writeBytes(reference(id), bytes);
      return true;
    },
    async exportFiles(files) {
      const value: unknown = await invoke('begin_export');
      if (value === null) return null;
      const exportId = reference(value);
      let count = 0;
      try {
        for await (const file of files) {
          const id: unknown = await invoke('begin_export_file', {
            exportId,
            name: file.name,
            size: file.bytes.byteLength,
          });
          await writeBytes(reference(id), file.bytes);
          count++;
        }
        return count;
      } finally {
        await invoke('end_export', { id: exportId });
      }
    },
    async readClipboard() {
      const value: unknown = await invoke('read_clipboard');
      if (typeof value !== 'string') throw new Error('Invalid clipboard response');
      return value;
    },
    async writeClipboard(text) {
      await invoke('write_clipboard', { text });
    },
    async readSession() {
      return invoke<unknown>('read_session');
    },
    async writeSession(snapshot) {
      await invoke('write_session', { snapshot });
    },
    async clearSession() {
      await invoke('clear_session');
    },
    async setTheme(mode, corners) {
      await invoke('set_theme', { mode, corners });
    },
  };
}

export async function openTauriAboutLink(link: AboutLink): Promise<void> {
  await invoke('open_about_link', { link });
}
