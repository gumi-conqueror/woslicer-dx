//! Local JSON persistence. Session contents never grant filesystem access.
use serde_json::Value;
use std::{
    fs,
    io::Write,
    path::{Path, PathBuf},
};
use tauri::AppHandle;
use tempfile::NamedTempFile;

// Recovery wraps the project with local bindings and UI settings.
const MAX_SESSION_BYTES: u64 = super::files::MAX_PROJECT_BYTES + 1024 * 1024;

pub(crate) fn atomic_write(path: &Path, bytes: &[u8]) -> Result<(), String> {
    let parent = path.parent().ok_or("missing data directory")?;
    fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    let mut temporary = NamedTempFile::new_in(parent).map_err(|error| error.to_string())?;
    temporary
        .write_all(bytes)
        .map_err(|error| error.to_string())?;
    temporary
        .as_file()
        .sync_all()
        .map_err(|error| error.to_string())?;
    temporary.persist(path).map_err(|error| error.to_string())?;
    Ok(())
}
fn session_path(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(super::app_data::data_dir(app)
        .map_err(|error| error.to_string())?
        .join("session-v2.json"))
}
#[tauri::command]
pub(crate) fn read_session(app: AppHandle) -> Result<Value, String> {
    match fs::read(session_path(&app)?) {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|error| error.to_string()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Value::Null),
        Err(error) => Err(error.to_string()),
    }
}
#[tauri::command]
pub(crate) fn write_session(snapshot: Value, app: AppHandle) -> Result<(), String> {
    let bytes = serde_json::to_vec(&snapshot).map_err(|error| error.to_string())?;
    if bytes.len() as u64 > MAX_SESSION_BYTES {
        return Err(super::files::exceeds("session", MAX_SESSION_BYTES));
    }
    atomic_write(&session_path(&app)?, &bytes)
}
#[tauri::command]
pub(crate) fn clear_session(app: AppHandle) -> Result<(), String> {
    match fs::remove_file(session_path(&app)?) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn a_write_replaces_the_file_and_leaves_no_temporary_file()
    -> Result<(), Box<dyn std::error::Error>> {
        let directory = tempfile::tempdir()?;
        let path = directory.path().join("session.json");
        atomic_write(&path, b"first")?;
        atomic_write(&path, b"second")?;
        assert_eq!(fs::read(&path)?, b"second");
        assert_eq!(fs::read_dir(directory.path())?.count(), 1);
        Ok(())
    }
}
