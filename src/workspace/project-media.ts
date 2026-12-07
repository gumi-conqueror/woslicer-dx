import { currentTrack, parseProject, ProjectFormatError } from '../project/codec';
import {
  isProjectFileName,
  PROJECT_EXTENSION,
  type MediaAsset,
  type ProjectDocument,
  type ProjectFile,
  type ProjectTrack,
} from '../project/schema';
import type { ChosenFile, FileDigest } from '../platform/contracts';
import type { DecodedAudio } from '../audio/audio-jobs';
import { audioFileFormat } from '../core/audio-formats';
import { defaultBaseName } from '../core/slices';
import { portableStem } from '../platform/file-names';

/** The digest of bytes that the page holds, as the desktop host reports it for a granted file. */
export async function digestBytes(bytes: Uint8Array): Promise<FileDigest> {
  // `digest` takes a view of an ArrayBuffer; the copy has one.
  const hash = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return {
    sha256: Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, '0')).join(
      '',
    ),
    byteLength: bytes.byteLength,
  };
}
/** Portable metadata includes media identity but never a host grant. */
export function identifyAudio(name: string, { sha256, byteLength }: FileDigest) {
  const format = audioFileFormat(name);
  if (!format) throw new ProjectFormatError('Unsupported audio extension');
  const integrity: NonNullable<MediaAsset['integrity']> = { algorithm: 'sha256', digest: sha256 };
  return { format, byteLength, integrity };
}
/** The audio file of the track being edited, or null before audio is chosen. */
export function matchesProjectAudio(
  asset: NonNullable<ProjectDocument['tracks'][number]['media']>,
  identity: ReturnType<typeof identifyAudio>,
  decoded: DecodedAudio,
): boolean {
  const { source } = decoded;
  return (
    asset.format === identity.format &&
    (asset.byteLength === null || asset.byteLength === identity.byteLength) &&
    (asset.sampleRateHz === null || asset.sampleRateHz === source.sampleRate) &&
    (asset.channels === null || asset.channels === source.channels) &&
    (asset.framesPerChannel === null || asset.framesPerChannel === source.length) &&
    (asset.integrity === null || asset.integrity.digest === identity.integrity.digest)
  );
}
type Identity = ReturnType<typeof identifyAudio>;

/**
 * The identity of a media file in a document: its id and the digest of its content. Audio
 * that the workspace read for one key belongs to no other file, also when a relink keeps
 * the id.
 */
export function mediaKey(asset: MediaAsset): string {
  return `${asset.mediaId}:${asset.integrity?.digest ?? ''}`;
}

function mediaAsset(
  mediaId: string,
  file: ChosenFile,
  identity: Identity,
  decoded: DecodedAudio,
): MediaAsset {
  const { source } = decoded;
  return {
    mediaId,
    name: file.name,
    ...identity,
    sampleRateHz: source.sampleRate,
    channels: source.channels,
    framesPerChannel: source.length,
    originHint: file.absolutePath ? { kind: 'desktop', pathHint: file.absolutePath } : null,
  };
}

/** The document with new audio on its track. A new name also renames the project and its slices. */
export function projectWithAudio(
  document: ProjectDocument,
  file: ChosenFile,
  identity: Identity,
  decoded: DecodedAudio,
  preserveBaseName: boolean,
  trackId: string | null = null,
): ProjectFile {
  const project = parseProject(document);
  const track = currentTrack(project, trackId);
  if (preserveBaseName) track.media = mediaAsset(crypto.randomUUID(), file, identity, decoded);
  else {
    setTrackAudio(track, file, identity, decoded);
    project.name = track.name;
  }
  return project;
}

/** New audio on a track: the track and its slices take the file's name, and the track is on. */
export function setTrackAudio(
  track: ProjectTrack,
  file: ChosenFile,
  identity: Identity,
  decoded: DecodedAudio,
): void {
  const name = file.name.replace(/\.[^.]+$/, '');
  track.media = mediaAsset(crypto.randomUUID(), file, identity, decoded);
  track.name = name;
  track.output.baseName = defaultBaseName(name);
  track.enabled = true;
}

/**
 * Records a relinked file on its track: the new path always, and the new
 * file identity when the user accepted a different file.
 */
export function relinkMedia(
  track: ProjectTrack,
  file: ChosenFile,
  identity: Identity,
  decoded: DecodedAudio,
  different: boolean,
): void {
  const { media } = track;
  if (!media) return;
  if (different) track.media = mediaAsset(media.mediaId, file, identity, decoded);
  else
    media.originHint = file.absolutePath ? { kind: 'desktop', pathHint: file.absolutePath } : null;
}

export function projectFileName(name: string): string {
  const stem = isProjectFileName(name) ? name.slice(0, -PROJECT_EXTENSION.length) : name;
  return `${portableStem(stem, 'project', 60)}${PROJECT_EXTENSION}`;
}
