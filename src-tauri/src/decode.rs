//! Native decoding of host-granted audio files for the page.
//!
//! The page receives the format of the audio first, then the interleaved 32-bit float
//! samples in raw chunks, then the end. The page and the WebAssembly decoder of the web
//! app share the decoder crate and its version.
use std::{
    collections::HashMap,
    fs::File,
    io::BufReader,
    path::Path,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
    },
};

use audio_decode::Decoder;
use serde::Serialize;
use tauri::{
    State,
    ipc::{Channel, InvokeResponseBody},
};

use crate::files::HostFiles;

/// Samples in one raw chunk: 1 MiB of 32-bit floats. Few large messages keep the IPC
/// cost low; decoders return packets of only a few thousand samples.
const CHUNK_SAMPLES: usize = 256 * 1024;

/// The messages of a decode other than the samples.
#[derive(Debug, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum Event {
    /// The format of the samples that follow.
    #[serde(rename_all = "camelCase")]
    Info {
        sample_rate: u32,
        channels: usize,
        /// Frames per channel that the file declares; the decoded count can differ.
        frames: Option<u64>,
        codec: &'static str,
    },
    /// Every chunk was sent.
    End,
}

/// The cancel switches of the decodes that run now, by the job id that the page chose.
#[derive(Debug, Default)]
pub(crate) struct DecodeJobs(Mutex<HashMap<String, Arc<AtomicBool>>>);

impl DecodeJobs {
    fn start(&self, job: &str) -> Arc<AtomicBool> {
        let cancelled = Arc::new(AtomicBool::new(false));
        self.0
            .lock()
            .expect("decode jobs lock poisoned")
            .insert(job.into(), Arc::clone(&cancelled));
        cancelled
    }
    fn finish(&self, job: &str) {
        self.0
            .lock()
            .expect("decode jobs lock poisoned")
            .remove(job);
    }
    fn cancel(&self, job: &str) {
        if let Some(cancelled) = self.0.lock().expect("decode jobs lock poisoned").get(job) {
            cancelled.store(true, Ordering::Relaxed);
        }
    }
    /// A page that reloads cannot receive the samples of its earlier decodes.
    pub(crate) fn cancel_all(&self) {
        for cancelled in self.0.lock().expect("decode jobs lock poisoned").values() {
            cancelled.store(true, Ordering::Relaxed);
        }
    }
}

fn message(error: impl std::fmt::Display) -> String {
    error.to_string()
}

/// Decodes the audio of `path` and gives each message to `send`, in order. A set
/// `cancelled` stops the decode between packets.
fn stream(
    path: &Path,
    cancelled: &AtomicBool,
    mut send: impl FnMut(InvokeResponseBody) -> Result<(), String>,
) -> Result<(), String> {
    let mut decoder =
        Decoder::open(BufReader::new(File::open(path).map_err(message)?)).map_err(message)?;
    let info = decoder.info();
    let format = Event::Info {
        sample_rate: info.sample_rate,
        channels: info.channels,
        frames: info.frames,
        codec: info.codec,
    };
    send(InvokeResponseBody::Json(
        serde_json::to_string(&format).map_err(message)?,
    ))?;
    // A chunk ends after a whole packet, so it holds whole frames.
    let mut chunk: Vec<u8> = Vec::with_capacity(CHUNK_SAMPLES * 4);
    while let Some(samples) = decoder.next_chunk().map_err(message)? {
        if cancelled.load(Ordering::Relaxed) {
            return Err("audio decoding cancelled".into());
        }
        chunk.extend(samples.iter().flat_map(|sample| sample.to_le_bytes()));
        if chunk.len() >= CHUNK_SAMPLES * 4 {
            let full = std::mem::replace(&mut chunk, Vec::with_capacity(CHUNK_SAMPLES * 4));
            send(InvokeResponseBody::Raw(full))?;
        }
    }
    if !chunk.is_empty() {
        send(InvokeResponseBody::Raw(chunk))?;
    }
    send(InvokeResponseBody::Json(
        serde_json::to_string(&Event::End).map_err(message)?,
    ))
}

/// Decodes a granted audio file into `events`. The command ends with the decode; the
/// page knows that every chunk arrived when it receives the end message.
#[tauri::command]
pub(crate) async fn decode_audio(
    reference: String,
    job: String,
    events: Channel<InvokeResponseBody>,
    files: State<'_, HostFiles>,
    jobs: State<'_, DecodeJobs>,
) -> Result<(), String> {
    let path = files.granted_path(&reference)?;
    let cancelled = jobs.start(&job);
    let result = tauri::async_runtime::spawn_blocking(move || {
        stream(&path, &cancelled, |body| events.send(body).map_err(message))
    })
    .await
    .map_err(message);
    jobs.finish(&job);
    result?
}

/// Stops a decode that the page no longer needs.
#[tauri::command]
pub(crate) fn cancel_decode(job: String, jobs: State<'_, DecodeJobs>) {
    jobs.cancel(&job);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    /// A 16-bit stereo WAV file of 48 kHz with the given interleaved samples.
    fn wav(samples: &[i16]) -> Result<tempfile::NamedTempFile, Box<dyn std::error::Error>> {
        let data = u32::try_from(samples.len() * 2)?;
        let mut file = tempfile::Builder::new().suffix(".wav").tempfile()?;
        file.write_all(b"RIFF")?;
        file.write_all(&(36 + data).to_le_bytes())?;
        file.write_all(b"WAVEfmt ")?;
        file.write_all(&16u32.to_le_bytes())?;
        file.write_all(&1u16.to_le_bytes())?; // PCM
        file.write_all(&2u16.to_le_bytes())?; // channels
        file.write_all(&48_000u32.to_le_bytes())?;
        file.write_all(&(48_000u32 * 4).to_le_bytes())?;
        file.write_all(&4u16.to_le_bytes())?; // bytes per frame
        file.write_all(&16u16.to_le_bytes())?;
        file.write_all(b"data")?;
        file.write_all(&data.to_le_bytes())?;
        for sample in samples {
            file.write_all(&sample.to_le_bytes())?;
        }
        Ok(file)
    }

    fn decode(path: &Path, cancelled: &AtomicBool) -> (Vec<String>, Vec<f32>, Result<(), String>) {
        let (mut json, mut samples) = (Vec::new(), Vec::new());
        let result = stream(path, cancelled, |body| {
            match body {
                InvokeResponseBody::Json(text) => json.push(text),
                InvokeResponseBody::Raw(bytes) => samples.extend(
                    bytes
                        .as_chunks::<4>()
                        .0
                        .iter()
                        .map(|b| f32::from_le_bytes(*b)),
                ),
            }
            Ok(())
        });
        (json, samples, result)
    }

    #[test]
    fn streams_the_format_the_samples_and_the_end() -> Result<(), Box<dyn std::error::Error>> {
        let file = wav(&[16384, -32768, 0, 8192])?;
        let (json, samples, result) = decode(file.path(), &AtomicBool::new(false));
        result?;
        assert_eq!(
            json,
            [
                r#"{"kind":"info","sampleRate":48000,"channels":2,"frames":2,"codec":"pcm_s16le"}"#,
                r#"{"kind":"end"}"#,
            ]
        );
        // 16-bit samples divided by 32768, interleaved left and right.
        assert_eq!(samples, [0.5, -1.0, 0.0, 0.25]);
        Ok(())
    }

    #[test]
    fn a_cancelled_decode_sends_no_samples_and_no_end() -> Result<(), Box<dyn std::error::Error>> {
        let file = wav(&[1, 2, 3, 4])?;
        let (json, samples, result) = decode(file.path(), &AtomicBool::new(true));
        assert_eq!(result, Err("audio decoding cancelled".into()));
        assert_eq!(json.len(), 1, "only the format: {json:?}");
        assert!(samples.is_empty());
        Ok(())
    }

    #[test]
    fn a_file_that_is_not_audio_fails_before_the_format() -> Result<(), Box<dyn std::error::Error>>
    {
        let mut file = tempfile::Builder::new().suffix(".wav").tempfile()?;
        file.write_all(b"not audio")?;
        let (json, _, result) = decode(file.path(), &AtomicBool::new(false));
        assert!(result.is_err());
        assert!(json.is_empty());
        Ok(())
    }
}
