//! Dialog-granted file references and bounded, atomic binary transfers.
use serde::{Deserialize, Serialize};
use std::{
    collections::{HashMap, HashSet},
    fs::File,
    io::{Read, Seek, SeekFrom, Write},
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{
    State,
    ipc::{InvokeBody, Request, Response},
};
use tempfile::NamedTempFile;
use uuid::Uuid;

// The largest chunk of one read or write. CHUNK_BYTES in src/platform/tauri.ts owns the size of
// the chunks that the app transfers; scripts/native-consistency.test.mjs checks that they agree.
pub(crate) const CHUNK_BYTES: usize = 1024 * 1024;
const MAX_FILE_BYTES: u64 = 2 * 1024 * 1024 * 1024;
// Keep aligned with PROJECT_FILE_MAX_BYTES in src/project/schema.ts.
// Memory budget for UTF-8 project JSON, including structured BMHelper data.
pub(crate) const MAX_PROJECT_BYTES: u64 = 64 * 1024 * 1024;

/// A byte budget as messages show it: `2 GiB`, `64 MiB`, `64.5 MiB`. `byteLimitText` in
/// src/project/schema.ts writes the same text.
pub(crate) fn limit_text(bytes: u64) -> String {
    const MIB: u64 = 1024 * 1024;
    const GIB: u64 = 1024 * MIB;
    if bytes.is_multiple_of(GIB) {
        format!("{} GiB", bytes / GIB)
    } else {
        format!("{} MiB", bytes as f64 / MIB as f64)
    }
}

/// The error for data that is larger than its byte budget.
pub(crate) fn exceeds(what: &str, limit: u64) -> String {
    format!("{what} exceeds {}", limit_text(limit))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum FileKind {
    Audio,
    Wos,
    Wosdx,
    Midi,
    Bmh,
    Wav,
}
impl FileKind {
    /// The app owns these lists, except the list of exported `Wav` slices: AUDIO_EXTENSIONS in
    /// src/core/audio-formats.ts, PROJECT_EXTENSION in src/project/schema.ts and the browser
    /// pickers in src/platform/browser.ts. scripts/native-consistency.test.mjs checks them.
    fn extensions(&self) -> &[&str] {
        match self {
            Self::Audio => &[
                "wav", "ogg", "oga", "flac", "mp3", "aac", "m4a", "mp4", "aif", "aiff", "mka",
                "mkv",
            ],
            Self::Wos => &["wos"],
            Self::Wosdx => &["wosdx"],
            Self::Midi => &["mid", "midi"],
            Self::Bmh => &["bmh"],
            Self::Wav => &["wav"],
        }
    }
    fn accepts(&self, path: &Path) -> bool {
        path.extension()
            .and_then(|v| v.to_str())
            .is_some_and(|extension| {
                self.extensions()
                    .iter()
                    .any(|candidate| extension.eq_ignore_ascii_case(candidate))
            })
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct OpenedFile {
    name: String,
    absolute_path: String,
    reference: String,
    size: u64,
}
/// The SHA-256 digest of a file in lowercase hexadecimal, and its length in bytes.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct FileDigest {
    sha256: String,
    byte_length: u64,
}
#[derive(Debug)]
struct PendingWrite {
    temporary: NamedTempFile,
    destination: PathBuf,
    expected: u64,
    written: u64,
}
#[derive(Debug)]
struct Export {
    id: String,
    directory: PathBuf,
    names: HashSet<String>,
}
#[derive(Debug, Default)]
struct Files {
    references: HashMap<String, PathBuf>,
    writes: HashMap<String, PendingWrite>,
    export: Option<Export>,
}
#[derive(Debug)]
pub(crate) struct HostFiles {
    inner: Mutex<Files>,
    grants_path: PathBuf,
}

impl HostFiles {
    /// A missing or unreadable grants file starts empty: the user selects the files again.
    pub(crate) fn load(directory: &Path) -> Self {
        let grants_path = directory.join("file-grants.json");
        let references = std::fs::read(&grants_path)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default();
        Self {
            inner: Mutex::new(Files {
                references,
                ..Files::default()
            }),
            grants_path,
        }
    }
    fn grant(&self, path: &Path) -> Result<OpenedFile, String> {
        let path = path.canonicalize().map_err(message)?;
        let file = File::open(&path).map_err(message)?;
        let mut files = self.inner.lock().expect("file state lock poisoned");
        let reference = files
            .references
            .iter()
            .find(|(_, old)| **old == path)
            .map(|(id, _)| id.clone())
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        let descriptor = descriptor(&path, &reference, &file)?;
        files.references.insert(reference.clone(), path);
        let json = serde_json::to_vec(&files.references).map_err(message)?;
        super::session::atomic_write(&self.grants_path, &json)?;
        Ok(descriptor)
    }
    fn reopen(&self, reference: &str) -> Result<OpenedFile, String> {
        let files = self.inner.lock().expect("file state lock poisoned");
        let path = files
            .references
            .get(reference)
            .ok_or("unknown file reference; select the file again")?;
        descriptor(path, reference, &File::open(path).map_err(message)?)
    }
    /// Resolves only media declared in a project selected through the native picker.
    fn project_media(&self, reference: &str, media_id: &str) -> Result<Option<OpenedFile>, String> {
        let project = self.reopen(reference)?;
        let project_path = Path::new(&project.absolute_path);
        if !FileKind::Wosdx.accepts(project_path) {
            return Err("expected a selected project file".into());
        }
        // `reopen` checked the size of the project file. The app validates the project;
        // the host only looks up the path of one media entry.
        let bytes = std::fs::read(project_path).map_err(message)?;
        let value: serde_json::Value = serde_json::from_slice(&bytes).map_err(message)?;
        // Version 1 lists media at the project level; later versions keep one per track.
        // src/project/schema.ts owns the layout; scripts/native-consistency.test.mjs checks
        // that these lookups follow it.
        let listed = value["media"].as_array().into_iter().flatten();
        let per_track = value["tracks"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|track| &track["media"]);
        let asset = listed
            .chain(per_track)
            .find(|asset| asset["mediaId"].as_str() == Some(media_id))
            .ok_or("media is not in the selected project")?;
        if asset["originHint"]["kind"] != "desktop" {
            return Ok(None);
        }
        let path = asset["originHint"]["pathHint"]
            .as_str()
            .ok_or("missing media path")?;
        let path = Path::new(path);
        if !path.is_absolute() || !FileKind::Audio.accepts(path) {
            return Err("project media requires an absolute supported audio path".into());
        }
        self.grant(path).map(Some)
    }
    /// The path of a file that the user granted.
    pub(crate) fn granted_path(&self, reference: &str) -> Result<PathBuf, String> {
        self.inner
            .lock()
            .expect("file state lock poisoned")
            .references
            .get(reference)
            .cloned()
            .ok_or_else(|| "unknown file reference; select the file again".into())
    }
    /// Reads one bounded chunk of a granted file. Every call opens the file, so a
    /// transfer keeps no state in the host.
    fn read_chunk(&self, reference: &str, offset: u64, length: usize) -> Result<Vec<u8>, String> {
        if length == 0 || length > CHUNK_BYTES {
            return Err("invalid read chunk size".into());
        }
        let mut file = File::open(self.granted_path(reference)?).map_err(message)?;
        let size = file.metadata().map_err(message)?.len();
        if offset > size || size > MAX_FILE_BYTES {
            return Err("read outside selected file".into());
        }
        let count = usize::try_from((size - offset).min(length as u64)).map_err(message)?;
        let mut bytes = vec![0; count];
        file.seek(SeekFrom::Start(offset)).map_err(message)?;
        file.read_exact(&mut bytes).map_err(message)?;
        Ok(bytes)
    }
    fn start_write(&self, destination: PathBuf, size: u64) -> Result<String, String> {
        let mut files = self.inner.lock().expect("file state lock poisoned");
        if files.export.is_some() {
            return Err("an export is active".into());
        }
        start_write(&mut files, destination, size)
    }
    pub(crate) fn reset_transfers(&self) {
        let mut files = self.inner.lock().expect("file state lock poisoned");
        files.writes.clear();
        files.export = None;
    }
}
fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}
/// Reads a file once and returns its digest. The bytes stay in the host.
fn digest(path: &Path) -> Result<FileDigest, String> {
    use sha2::{Digest, Sha256};
    let mut file = File::open(path).map_err(message)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0; CHUNK_BYTES];
    let mut byte_length = 0;
    loop {
        let count = match file.read(&mut buffer) {
            Ok(0) => break,
            Ok(count) => count,
            Err(error) if error.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(error) => return Err(message(error)),
        };
        hasher.update(&buffer[..count]);
        byte_length += count as u64;
    }
    let sha256 = hasher
        .finalize()
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect();
    Ok(FileDigest {
        sha256,
        byte_length,
    })
}
fn descriptor(path: &Path, reference: &str, file: &File) -> Result<OpenedFile, String> {
    let metadata = file.metadata().map_err(message)?;
    if !metadata.is_file() || metadata.len() > MAX_FILE_BYTES {
        return Err(format!(
            "file is not a regular file or exceeds {}",
            limit_text(MAX_FILE_BYTES)
        ));
    }
    if FileKind::Wosdx.accepts(path) && metadata.len() > MAX_PROJECT_BYTES {
        return Err(exceeds("project", MAX_PROJECT_BYTES));
    }
    let name = path
        .file_name()
        .ok_or("missing file name")?
        .to_string_lossy()
        .into_owned();
    Ok(OpenedFile {
        name,
        absolute_path: path
            .to_str()
            .ok_or("file path is not valid Unicode")?
            .into(),
        reference: reference.into(),
        size: metadata.len(),
    })
}
fn start_write(files: &mut Files, destination: PathBuf, size: u64) -> Result<String, String> {
    if FileKind::Wosdx.accepts(&destination) && size > MAX_PROJECT_BYTES {
        return Err(exceeds("project", MAX_PROJECT_BYTES));
    }
    if size > MAX_FILE_BYTES {
        return Err(exceeds("output", MAX_FILE_BYTES));
    }
    if !files.writes.is_empty() {
        return Err("another output is still being written".into());
    }
    let parent = destination.parent().ok_or("missing output directory")?;
    let temporary = NamedTempFile::new_in(parent).map_err(message)?;
    let id = Uuid::new_v4().to_string();
    files.writes.insert(
        id.clone(),
        PendingWrite {
            temporary,
            destination,
            expected: size,
            written: 0,
        },
    );
    Ok(id)
}

pub(crate) fn validate_name(name: &str) -> Result<(), String> {
    if name.is_empty()
        || name.len() > 240
        || name == "."
        || name == ".."
        || name.ends_with(['.', ' '])
        || name
            .chars()
            .any(|c| c.is_control() || "<>:\"/\\|?*".contains(c))
    {
        return Err("output must have a plain, portable file name".into());
    }
    let stem = name
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    if matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ["COM", "LPT"].iter().any(|prefix| {
            stem.strip_prefix(prefix).is_some_and(|suffix| {
                matches!(suffix, "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9")
            })
        })
    {
        return Err("reserved output file name".into());
    }
    Ok(())
}

#[tauri::command]
pub(crate) async fn open_file(
    kind: FileKind,
    state: State<'_, HostFiles>,
) -> Result<Option<OpenedFile>, String> {
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("Supported files", kind.extensions())
        .pick_file()
        .await
    else {
        return Ok(None);
    };
    if !kind.accepts(file.path()) {
        return Err("unsupported file extension".into());
    }
    state.grant(file.path()).map(Some)
}
/// Files dragged onto the main window. Dropping files is a user choice like the
/// file picker, so dropped audio and project files get the same grants. The page
/// receives `drop-active` while files hover over the window and `files-dropped`
/// with the granted files; other files are left out.
pub(crate) fn drag_drop(window: &tauri::Window, event: &tauri::DragDropEvent) {
    use tauri::{Emitter, Manager};
    let emit = |name: &str, payload: serde_json::Value| {
        if let Err(error) = window.emit(name, payload) {
            eprintln!("could not report a file drop: {error}");
        }
    };
    match event {
        tauri::DragDropEvent::Enter { .. } => emit("drop-active", true.into()),
        tauri::DragDropEvent::Leave => emit("drop-active", false.into()),
        tauri::DragDropEvent::Drop { paths, .. } => {
            let state = window.state::<HostFiles>();
            let files: Vec<OpenedFile> = paths
                .iter()
                .filter(|path| FileKind::Audio.accepts(path) || FileKind::Wosdx.accepts(path))
                .filter_map(|path| state.grant(path).ok())
                .collect();
            emit("drop-active", false.into());
            match serde_json::to_value(files) {
                Ok(value) => emit("files-dropped", value),
                Err(error) => eprintln!("could not report a file drop: {error}"),
            }
        }
        _ => {}
    }
}
#[tauri::command]
pub(crate) async fn open_files(
    kind: FileKind,
    state: State<'_, HostFiles>,
) -> Result<Vec<OpenedFile>, String> {
    let Some(files) = rfd::AsyncFileDialog::new()
        .add_filter("Supported files", kind.extensions())
        .pick_files()
        .await
    else {
        return Ok(Vec::new());
    };
    files
        .iter()
        .filter(|file| kind.accepts(file.path()))
        .map(|file| state.grant(file.path()))
        .collect()
}
#[tauri::command]
pub(crate) fn reopen_file(
    reference: String,
    state: State<'_, HostFiles>,
) -> Result<OpenedFile, String> {
    state.reopen(&reference)
}
#[tauri::command]
pub(crate) fn open_project_media(
    project_reference: String,
    media_id: String,
    state: State<'_, HostFiles>,
) -> Result<Option<OpenedFile>, String> {
    state.project_media(&project_reference, &media_id)
}
#[tauri::command]
pub(crate) fn read_file_chunk(
    reference: String,
    offset: u64,
    length: usize,
    state: State<'_, HostFiles>,
) -> Result<Response, String> {
    state
        .read_chunk(&reference, offset, length)
        .map(Response::new)
}
/// The digest of a granted file. The page records it as the identity of project media,
/// so the page does not read audio that the host decodes.
#[tauri::command]
pub(crate) async fn hash_file(
    reference: String,
    state: State<'_, HostFiles>,
) -> Result<FileDigest, String> {
    let path = state.granted_path(&reference)?;
    tauri::async_runtime::spawn_blocking(move || digest(&path))
        .await
        .map_err(message)?
}
#[tauri::command]
pub(crate) async fn prepare_save(
    kind: FileKind,
    name: String,
    size: u64,
    state: State<'_, HostFiles>,
) -> Result<Option<String>, String> {
    validate_name(&name)?;
    if matches!(kind, FileKind::Audio) {
        return Err("audio sources cannot be overwritten".into());
    }
    let Some(file) = rfd::AsyncFileDialog::new()
        .add_filter("Output", kind.extensions())
        .set_file_name(&name)
        .save_file()
        .await
    else {
        return Ok(None);
    };
    if !kind.accepts(file.path()) {
        return Err("unsupported output extension".into());
    }
    state.start_write(file.path().to_path_buf(), size).map(Some)
}
#[tauri::command]
pub(crate) async fn begin_export(state: State<'_, HostFiles>) -> Result<Option<String>, String> {
    let Some(directory) = rfd::AsyncFileDialog::new().pick_folder().await else {
        return Ok(None);
    };
    let directory = directory.path().canonicalize().map_err(message)?;
    let mut files = state.inner.lock().expect("file state lock poisoned");
    if files.export.is_some() || !files.writes.is_empty() {
        return Err("another export is active".into());
    }
    let id = Uuid::new_v4().to_string();
    files.export = Some(Export {
        id: id.clone(),
        directory,
        names: HashSet::new(),
    });
    Ok(Some(id))
}
#[tauri::command]
pub(crate) async fn begin_export_file(
    export_id: String,
    name: String,
    size: u64,
    state: State<'_, HostFiles>,
) -> Result<String, String> {
    validate_name(&name)?;
    let destination = {
        let files = state.inner.lock().expect("file state lock poisoned");
        let export = files
            .export
            .as_ref()
            .filter(|export| export.id == export_id)
            .ok_or("unknown export")?;
        if export.names.contains(&name.to_lowercase()) {
            return Err("duplicate export file name".into());
        }
        export.directory.join(&name)
    };
    if destination.exists() {
        let answer = rfd::AsyncMessageDialog::new()
            .set_title("Replace file?")
            .set_description(format!("Replace {name} in the selected folder?"))
            .set_buttons(rfd::MessageButtons::YesNo)
            .show()
            .await;
        if answer != rfd::MessageDialogResult::Yes {
            return Err("export cancelled; existing file was kept".into());
        }
    }
    let mut files = state.inner.lock().expect("file state lock poisoned");
    let export = files
        .export
        .as_mut()
        .filter(|export| export.id == export_id)
        .ok_or("export ended")?;
    export.names.insert(name.to_lowercase());
    start_write(&mut files, destination, size)
}
#[tauri::command]
pub(crate) fn write_chunk(request: Request<'_>, state: State<'_, HostFiles>) -> Result<(), String> {
    let id = request
        .headers()
        .get("x-write-id")
        .and_then(|v| v.to_str().ok())
        .ok_or("missing write reference")?;
    let InvokeBody::Raw(bytes) = request.body() else {
        return Err("expected raw binary bytes".into());
    };
    append_chunk(
        &mut state.inner.lock().expect("file state lock poisoned"),
        id,
        bytes,
    )
}
fn append_chunk(files: &mut Files, id: &str, bytes: &[u8]) -> Result<(), String> {
    if bytes.is_empty() || bytes.len() > CHUNK_BYTES {
        return Err("invalid write chunk size".into());
    }
    let pending = files.writes.get_mut(id).ok_or("unknown write reference")?;
    let next = pending
        .written
        .checked_add(bytes.len() as u64)
        .filter(|next| *next <= pending.expected)
        .ok_or("write exceeds declared output size")?;
    pending.temporary.write_all(bytes).map_err(message)?;
    pending.written = next;
    Ok(())
}
#[tauri::command]
pub(crate) fn finish_write(id: String, state: State<'_, HostFiles>) -> Result<(), String> {
    finish(
        &mut state.inner.lock().expect("file state lock poisoned"),
        &id,
    )
}
fn finish(files: &mut Files, id: &str) -> Result<(), String> {
    let pending = files.writes.remove(id).ok_or("unknown write reference")?;
    if pending.written != pending.expected {
        return Err("incomplete output; original file was kept".into());
    }
    pending.temporary.as_file().sync_all().map_err(message)?;
    pending
        .temporary
        .persist(pending.destination)
        .map_err(message)?;
    Ok(())
}
#[tauri::command]
pub(crate) fn cancel_write(id: String, state: State<'_, HostFiles>) {
    state
        .inner
        .lock()
        .expect("file state lock poisoned")
        .writes
        .remove(&id);
}
#[tauri::command]
pub(crate) fn end_export(id: String, state: State<'_, HostFiles>) -> Result<(), String> {
    let mut files = state.inner.lock().expect("file state lock poisoned");
    if !files.export.as_ref().is_some_and(|export| export.id == id) {
        return Err("unknown export".into());
    }
    files.writes.clear();
    files.export = None;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limit_text_names_whole_gibibytes_and_otherwise_mebibytes() {
        assert_eq!(limit_text(MAX_FILE_BYTES), "2 GiB");
        assert_eq!(limit_text(MAX_PROJECT_BYTES), "64 MiB");
        assert_eq!(limit_text(MAX_PROJECT_BYTES + 1024 * 1024), "65 MiB");
        assert_eq!(limit_text(MAX_PROJECT_BYTES + 512 * 1024), "64.5 MiB");
        assert_eq!(exceeds("output", MAX_FILE_BYTES), "output exceeds 2 GiB");
    }
    use std::fs;

    #[test]
    fn project_files_are_bounded_before_transfer() -> Result<(), Box<dyn std::error::Error>> {
        let directory = tempfile::tempdir()?;
        let path = directory.path().join("project.WOSDX");
        assert!(FileKind::Wosdx.accepts(&path));
        let file = File::create(&path)?;
        file.set_len(MAX_PROJECT_BYTES + 1)?;
        assert!(descriptor(&path, "grant", &file).is_err());
        file.set_len(MAX_PROJECT_BYTES)?;
        assert_eq!(descriptor(&path, "grant", &file)?.size, MAX_PROJECT_BYTES);
        let mut files = Files::default();
        assert!(start_write(&mut files, path, MAX_PROJECT_BYTES + 1).is_err());
        assert!(files.writes.is_empty());
        Ok(())
    }

    #[test]
    fn renderer_reload_discards_temporary_writes() -> Result<(), Box<dyn std::error::Error>> {
        let directory = tempfile::tempdir()?;
        let state = HostFiles::load(directory.path());
        let target = directory.path().join("slice.wav");
        fs::write(&target, b"original")?;
        let id = state.start_write(target.clone(), 3)?;
        append_chunk(
            &mut state.inner.lock().expect("test state lock poisoned"),
            &id,
            &[0, 1],
        )?;
        state.reset_transfers();
        assert_eq!(fs::read(&target)?, b"original");
        assert_eq!(fs::read_dir(directory.path())?.count(), 1);
        assert!(state.start_write(target, 0).is_ok());
        Ok(())
    }
    #[test]
    fn rejects_paths_reserved_names_and_streams() {
        for name in [
            "../escape.wav",
            "a/b.wav",
            "a\\b.wav",
            "C:escape.wav",
            "a:stream",
            "NUL.wav",
            "COM1",
            "bad. ",
            "",
            ".",
            "..",
        ] {
            assert!(validate_name(name).is_err(), "{name}");
        }
        for name in ["slice-001.wav", "音声.wav", "COM10.wav"] {
            assert!(validate_name(name).is_ok(), "{name}");
        }
    }
    #[test]
    fn writes_exact_binary_and_preserves_original_on_failure()
    -> Result<(), Box<dyn std::error::Error>> {
        let directory = tempfile::tempdir()?;
        let destination = directory.path().join("out.wav");
        fs::write(&destination, b"original")?;
        let mut files = Files::default();
        let id = start_write(&mut files, destination.clone(), 4)?;
        append_chunk(&mut files, &id, &[0, 255])?;
        assert!(finish(&mut files, &id).is_err());
        assert_eq!(fs::read(&destination)?, b"original");
        let id = start_write(&mut files, destination.clone(), 4)?;
        assert!(append_chunk(&mut files, &id, &[1; 5]).is_err());
        append_chunk(&mut files, &id, &[0, 255, 128, 1])?;
        finish(&mut files, &id)?;
        assert_eq!(fs::read(destination)?, [0, 255, 128, 1]);
        assert!(files.writes.is_empty());
        Ok(())
    }
    #[test]
    fn only_dialog_grants_can_reopen_and_survive_restart() -> Result<(), Box<dyn std::error::Error>>
    {
        let directory = tempfile::tempdir()?;
        let file = directory.path().join("audio.wav");
        fs::write(&file, [0, 1, 2])?;
        let state = HostFiles::load(directory.path());
        assert!(state.reopen(&file.to_string_lossy()).is_err());
        let opened = state.grant(&file)?;
        assert_eq!(opened.size, 3);
        assert_eq!(Path::new(&opened.absolute_path), file.canonicalize()?);
        let reloaded = HostFiles::load(directory.path());
        assert_eq!(reloaded.reopen(&opened.reference)?.name, "audio.wav");
        assert!(reloaded.reopen("fabricated-reference").is_err());
        Ok(())
    }
    #[test]
    fn selected_project_resolves_absolute_media_and_persists_its_grant()
    -> Result<(), Box<dyn std::error::Error>> {
        let directory = tempfile::tempdir()?;
        let media = directory.path().join("audio.FLAC");
        fs::write(&media, [0, 1, 2])?;
        let project = directory.path().join("project.wosdx");
        let asset = serde_json::json!(
            {"mediaId": "audio", "originHint": {"kind": "desktop", "pathHint": media}}
        );
        // The layout of the current format: one media entry per track.
        fs::write(
            &project,
            serde_json::to_vec(
                &serde_json::json!({"tracks": [{"media": null}, {"media": asset}]}),
            )?,
        )?;
        let state = HostFiles::load(directory.path());
        assert!(
            state
                .project_media(&project.to_string_lossy(), "audio")
                .is_err()
        );
        let selected = state.grant(&project)?;
        assert!(state.project_media(&selected.reference, "other").is_err());
        assert!(state.project_media(&selected.reference, "audio")?.is_some());
        // The layout of version 1: the media entries are listed at the project level.
        fs::write(
            &project,
            serde_json::to_vec(&serde_json::json!({"media": [asset]}))?,
        )?;
        let opened = state
            .project_media(&selected.reference, "audio")?
            .ok_or("missing media")?;
        assert_eq!(Path::new(&opened.absolute_path), media.canonicalize()?);
        assert_eq!(
            HostFiles::load(directory.path())
                .reopen(&opened.reference)?
                .size,
            3
        );
        assert!(state.project_media(&opened.reference, "audio").is_err());
        fs::remove_file(media)?;
        assert!(state.project_media(&selected.reference, "audio").is_err());
        Ok(())
    }
    #[test]
    fn project_media_rejects_relative_paths_and_other_file_types()
    -> Result<(), Box<dyn std::error::Error>> {
        let directory = tempfile::tempdir()?;
        let project = directory.path().join("project.wosdx");
        fs::write(&project, b"{}")?;
        let state = HostFiles::load(directory.path());
        let selected = state.grant(&project)?;
        let private = directory.path().join("private.json");
        fs::write(&private, b"{}")?;
        for path in [PathBuf::from("audio.wav"), private] {
            fs::write(
                &project,
                serde_json::to_vec(&serde_json::json!({
                    "media": [{"mediaId": "audio", "originHint": {"kind": "desktop", "pathHint": path}}]
                }))?,
            )?;
            assert!(
                state.project_media(&selected.reference, "audio").is_err(),
                "{path:?}"
            );
        }
        Ok(())
    }
    #[test]
    fn reads_chunks_of_granted_files_only() -> Result<(), Box<dyn std::error::Error>> {
        let directory = tempfile::tempdir()?;
        let file = directory.path().join("audio.wav");
        fs::write(&file, [0, 1, 2, 3])?;
        let state = HostFiles::load(directory.path());
        assert!(state.read_chunk(&file.to_string_lossy(), 0, 1).is_err());
        let opened = state.grant(&file)?;
        assert_eq!(state.read_chunk(&opened.reference, 1, 2)?, [1, 2]);
        // The last chunk ends at the end of the file.
        assert_eq!(state.read_chunk(&opened.reference, 3, CHUNK_BYTES)?, [3]);
        assert!(state.read_chunk(&opened.reference, 5, 1).is_err());
        assert!(state.read_chunk(&opened.reference, 0, 0).is_err());
        assert!(
            state
                .read_chunk(&opened.reference, 0, CHUNK_BYTES + 1)
                .is_err()
        );
        Ok(())
    }
    #[test]
    fn hashes_granted_files_in_the_host() -> Result<(), Box<dyn std::error::Error>> {
        let directory = tempfile::tempdir()?;
        let state = HostFiles::load(directory.path());
        let short = directory.path().join("abc.wav");
        fs::write(&short, b"abc")?;
        assert!(state.granted_path(&short.to_string_lossy()).is_err());
        let opened = state.grant(&short)?;
        // The examples of FIPS 180-2: "abc", and one million times "a".
        assert_eq!(
            digest(&state.granted_path(&opened.reference)?)?,
            FileDigest {
                sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad".into(),
                byte_length: 3,
            }
        );
        let long = directory.path().join("long.flac");
        fs::write(&long, vec![b'a'; 1_000_000])?;
        assert_eq!(
            digest(&long)?,
            FileDigest {
                sha256: "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0".into(),
                byte_length: 1_000_000,
            }
        );
        Ok(())
    }
    #[test]
    fn a_file_granted_again_keeps_its_reference() -> Result<(), Box<dyn std::error::Error>> {
        let directory = tempfile::tempdir()?;
        let state = HostFiles::load(directory.path());
        let first = directory.path().join("first.wav");
        fs::write(&first, [0])?;
        let opened = state.grant(&first)?;
        assert_eq!(state.grant(&first)?.reference, opened.reference);
        Ok(())
    }
    #[test]
    fn bounds_chunks_and_concurrent_writes() -> Result<(), Box<dyn std::error::Error>> {
        let directory = tempfile::tempdir()?;
        let mut files = Files::default();
        let destination = directory.path().join("out.wav");
        assert!(start_write(&mut files, destination.clone(), MAX_FILE_BYTES + 1).is_err());
        let id = start_write(&mut files, destination.clone(), CHUNK_BYTES as u64 + 1)?;
        assert!(start_write(&mut files, destination, 0).is_err());
        assert!(append_chunk(&mut files, &id, &vec![0; CHUNK_BYTES + 1]).is_err());
        assert!(append_chunk(&mut files, "other", &[1]).is_err());
        files.writes.remove(&id);
        assert_eq!(fs::read_dir(directory.path())?.count(), 0);
        Ok(())
    }
}
