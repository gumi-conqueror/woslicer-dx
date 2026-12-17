# Changelog

**English** · [中文](CHANGELOG.zh-CN.md)

## 2.0.0-rc.1 — 2026-12-17

### Before upgrading

- 1.x cannot open projects saved by this version. Keep a copy of each project that you still edit in 1.x.
- Recovery data of 1.x is not restored. Save open work in 1.x first.
- This version does not open projects of the 2.0.0 alpha and beta versions or restore their recovery data. To keep the markers of a track, export it as .wos in that version first.

### Added

- Several audio tracks in a project, each with its own audio, markers and output settings. Add tracks from the **Track** menu or drop several audio files on the window.
- Playback mixes all tracks. Each track has a gain slider, mute and solo.
- Linked markers: with **Edit → Share markers across tracks** on, markers are added, moved and removed on every track together.
- With several tracks, **Export all slices** opens a window to choose which track is cut at which markers.
- Toolbars replace the row of BPM and grid and the playback strip. **View → Customize toolbars** sets their buttons.
- **Tools → Settings** changes the keyboard and controller bindings.
- Command wheel: hold View on the controller or R on the keyboard, point at a command and release.
- The **Controls** panel lists the mouse actions, shortcuts and controller buttons that you can use.
- Tooltips tell what each button and control does.
- A Classic theme with the look of classic Windows and retro icons.
- Drag the ruler to move the view, and drag up or down to zoom. On a touch screen, two fingers move and zoom the view.
- The BPM of the first audio in a project is detected.
- The mouse wheel changes the number box under the pointer.

### Changed

- The timeline has no 256-measure limit. Exporting `.wos` keeps the first 256 measures.
- New projects start with a Shift of −0.1 tick, as in the original woslicer.
- Controller buttons follow common game conventions: A adds a marker, X toggles it, Y previews, B clears the selection and RT plays. The left stick moves the cursor, and the right stick scrolls and zooms the view.
- **Tools → Calibrate tap timing** no longer opens a window: during playback, a bar above the timeline measures the delay of your taps. The offset stays on this device.
- **Stop** moves the playhead back to where playback started.
- The fade-out and the noise gate moved to the new **Slice processing** panel, and **Edge detect** moved to the **Markers** panel.
- The theme moved to **Tools → Settings**, and the language moved to a globe button at the top right of the window.
- The light and dark themes have new colors.
- Audio takes less memory, and the desktop app loads audio faster.
- Linux: a .tar.zst replaces the .deb and the AppImage.

### Fixed

- Markers before the audio start no longer make the export fail: their slices begin with silence.
- At playback rates other than 1×, tapped markers no longer land too early or too late.
- The window no longer stalls while a long audio file loads.

## 1.2.0 — 2026-11-25

### Added

- Record markers with keyboard, Xbox or YuanCon controls, with seeking and playback-speed controls.
- Save marker key numbers 1–7 and chords in `.wosdx` projects.
- Import FLAC, MP3, AAC-LC, ALAC and AIFF, including supported audio in MKV/MKA files.
- Keep higher-precision source samples during editing. WAV export remains 16-bit PCM.

## 1.1.1 — 2026-11-21

### Changed

- Shorter, consistent interface labels and help text in English, Chinese, Japanese and Korean.

### Fixed

- Menus and controller input remain available while audio loads. Parameter and marker edits made during loading are preserved.
- Playback controls remain available for the current audio while replacement audio loads.
- Switching interface languages uses the correct fonts and keeps the menu bar height consistent.

## 1.1.0 — 2026-11-21

### Added

- A frameless desktop layout with a waveform overview and side panels. When space runs out, the oldest open panel closes.
- Alt menu navigation and Xbox controls for frequent editing actions. Menu hints follow the active input device.
- Help includes an operation guide, troubleshooting and desktop/web data cleanup instructions.
- Exiting with unsaved changes asks for confirmation.

### Changed

- Calibration moves to Tools; About and the guide move to Help.

### Fixed

- Cut lists fit the panel height, and opening BMHelper keeps the module bar width stable.
- Playback and cue volumes update while dragging their sliders.

## 1.0.2 — 2026-11-19

No user-facing functional changes.

## 1.0.1 — 2026-11-13

### Added

- About includes links to the project and credited tools.

### Fixed

- Waveforms stay sharp and connected when zoomed. The timeline fits resized windows.
- Short Ogg files load completely.
- The web app starts correctly and shows build information offline.

## 1.0.0 — 2026-11-13

### Added

- Save cuts, settings and BMHelper work in `.wosdx` projects; relink moved audio.
- Preserve Unicode division names and ZZ/FF numbering in DX projects.
- View multi-track projects and save them unchanged.
- Import `.wos` settings and older saved sessions.
- Show loading and session recovery progress.

### Fixed

- Read and write the original BMHelper beta 4′ format, including Japanese names. BMH export warns when it must substitute name characters.
- Desktop projects reconnect saved audio paths and remember relinked files.
- Save large BMHelper projects and keep their contents in sync with undo, redo and reopening.
- Show the original format of 32-bit WAV files; processing and output remain 16-bit.
- Preserve damaged recovery files until discarded, and report failed recovery saves.

## 0.3.0 — 2026-11-08

### Added

- Light, dark and system themes. Interface language can also follow the system.
- Restore the previous session on launch, including audio, cuts and settings.
- Close the current audio and clear unsaved work after confirmation.
- Inspect individual samples when zooming in, and toggle the RMS waveform overlay.

### Fixed

- Dense waveforms stay readable when zooming and on high-resolution screens.

## 0.2.1 — 2026-11-07

### Added

- Adjust playback and slice-preview volume, with levels shown in dB.

### Fixed

- Cuts at the audio's end export correctly. Slice tails no longer produce a reversed echo there.

## 0.2.0 — 2026-11-07

### Added

- Built-in BMHelper turns key-sound MIDI into recording sequences and cuts, with MIDI and BMS export.

## 0.1.3 — 2026-11-06

### Added

- Use the [browser version](https://woslicer-dx.pages.dev/) without installing the app.

### Fixed

- Japanese interface terms match the original woslicerIII.

## 0.1.2 — 2026-11-05

### Added

- Renamed the app to **woslicer-dx**.
- English, Chinese, Japanese and Korean interface options.

### Fixed

- The left arrow moves the cursor left. Scrolling and zooming keep the cursor visible.
- Replaying a slice starts it again without overlapping the previous playback.
- Cuts placed before loading audio appear on the timeline.
- Q/W grid changes update the grid selector.
- Deleted cuts no longer interfere with copying, cutting or quantizing the selection.

## 0.1.1 — 2026-11-04

### Added

- About shows version and build details for reporting problems.
- Portable packages play OGG files without an extra installation.

## 0.1.0 — 2026-11-02

### Added

- Import WAV/OGG, edit cuts on the timeline and export WAV slices.
- Import/export `.wos` settings and copy cuts to BMSE.
- Tap calibration, frequency-band display and automatic cut detection.

### Fixed

- Grid lines, snapping and keyboard movement agree.
