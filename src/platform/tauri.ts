import { Channel, invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { z } from 'zod';
import { MEDIA_FILE_MAX_BYTES } from '../project/schema';
import type {
  ChosenFile,
  NativeDecode,
  NativeDecodeMessage,
  OpenedFile,
  Platform,
} from './contracts';
import type { AboutLink } from './about-links';

/**
 * The size of one chunk of a file transfer to or from the host. The host repeats it in
 * src-tauri/src/files.rs and rejects larger chunks; scripts/native-consistency.test.mjs checks
 * that the values agree.
 */
const CHUNK_BYTES = 1024 * 1024;
/** A granted file as the host describes it. The host also applies the smaller limit of project files. */
const hostFileSchema = z.object({
  name: z.string(),
  reference: z.string().min(1),
  absolutePath: z.string().min(1),
  size: z.number().int().min(0).max(MEDIA_FILE_MAX_BYTES),
});
type HostFile = z.infer<typeof hostFileSchema>;
/** The digest of a granted file as the host reports it. */
const fileDigestSchema = z.object({
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  byteLength: z.number().int().min(0).max(MEDIA_FILE_MAX_BYTES),
});

function reference(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error('Invalid host reference');
  return value;
}

function hostFile(value: unknown): HostFile {
  const parsed = hostFileSchema.safeParse(value);
  if (!parsed.success) throw new Error('Invalid host file descriptor');
  return parsed.data;
}

/** Reads the bytes of a granted file in chunks. */
async function readOpened(file: HostFile): Promise<OpenedFile> {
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

/** The messages of a native decode other than the samples. */
const decodeEventSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('info'),
    sampleRate: z.int().min(1).max(768_000),
    channels: z.int().min(1).max(64),
    frames: z.int().min(0).nullable(),
    codec: z.string().min(1).max(64),
  }),
  z.object({ kind: z.literal('end') }),
]);

/**
 * Decodes a granted audio file in the host. The host sends the format, the samples as raw
 * little-endian floats, then an end message: the command itself can return before the
 * last messages arrive.
 */
function decodeNative(
  reference: string,
  receive: (message: NativeDecodeMessage) => void,
): NativeDecode {
  const job = crypto.randomUUID();
  let settled = false;
  const cancel = () => {
    if (!settled) void invoke('cancel_decode', { job }).catch(() => undefined);
  };
  const events = new Channel<unknown>();
  const endReceived = new Promise<void>((resolve, reject) => {
    events.onmessage = (message) => {
      try {
        if (message instanceof ArrayBuffer) {
          receive(new Float32Array(message));
          return;
        }
        const event = decodeEventSchema.parse(message);
        if (event.kind === 'end') resolve();
        else {
          const { sampleRate, channels, frames, codec } = event;
          receive({ sampleRate, channels, frames, codec });
        }
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
        cancel();
      }
    };
  });
  const finished = Promise.all([invoke('decode_audio', { reference, job, events }), endReceived])
    .then(() => undefined)
    .finally(() => {
      settled = true;
    });
  return { finished, cancel };
}

/** A file that the host granted, read only when it is opened. */
function chosenFile(file: HostFile): ChosenFile {
  const { name, reference, absolutePath } = file;
  return { name, reference, absolutePath, open: () => readOpened(file) };
}

export function createTauriPlatform(): Platform {
  return {
    kind: 'tauri',
    async openFile(kind) {
      const value: unknown = await invoke('open_file', { kind });
      return value === null ? null : readOpened(hostFile(value));
    },
    async chooseAudio(multiple) {
      if (multiple) {
        const files = z
          .array(hostFileSchema)
          .safeParse(await invoke('open_files', { kind: 'audio' }));
        if (!files.success) throw new Error('Invalid host file descriptor');
        return files.data.map(chosenFile);
      }
      const value: unknown = await invoke('open_file', { kind: 'audio' });
      return value === null ? [] : [chosenFile(hostFile(value))];
    },
    async reopenFile(id) {
      return chosenFile(hostFile(await invoke<unknown>('reopen_file', { reference: id })));
    },
    decodeAudio: decodeNative,
    async hashFile(id) {
      const digest = fileDigestSchema.safeParse(await invoke('hash_file', { reference: id }));
      if (!digest.success) throw new Error('Invalid host file digest');
      return digest.data;
    },
    watchDrops({ active, dropped }) {
      const stops = [
        listen<unknown>('drop-active', (event) => active(event.payload === true)),
        listen<unknown>('files-dropped', (event) => {
          const files = z.array(hostFileSchema).safeParse(event.payload);
          if (files.success) dropped(files.data.map(chosenFile));
        }),
      ];
      return () => {
        for (const stop of stops) void stop.then((unlisten) => unlisten());
      };
    },
    async openProjectMedia(projectReference, mediaId) {
      const value: unknown = await invoke('open_project_media', { projectReference, mediaId });
      return value === null ? null : chosenFile(hostFile(value));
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
    async setAppIcon(icon) {
      await invoke('set_app_icon', { icon });
    },
  };
}

export async function openTauriAboutLink(link: AboutLink): Promise<void> {
  await invoke('open_about_link', { link });
}
