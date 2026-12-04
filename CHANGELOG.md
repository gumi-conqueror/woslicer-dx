# Changelog

**English** · [中文](CHANGELOG.zh-CN.md)

## 2.0.0-alpha.14 — 2026-12-02

### Added

- On the first start, the app asks for the language and selects the detected one.
- The **Project** menu has **Copy to BMSE clipboard** and **Paste from BMSE clipboard**.
- **Help → Troubleshoot** shows how much memory the audio of each track takes.
- Collapse a track to its name line with the arrow before its name or **Track → Collapse track**.
- While audio decodes, its track shows a rough waveform of the decoded part.

### Changed

- The language menu is a globe button at the top right of the title bar and lists each language in its own name.
- Earlier 2.0 alphas cannot open projects saved by this version. Recovery data of the single-track alphas is not restored.
- Text fields, lists and check boxes have clearer edges in the light and dark themes.
- The **Band detect** panel shows the line of each band beside its name, so you can tell the band lines on the timeline apart.
- Each track's audio takes about a quarter less memory.
- In the desktop app, each track also takes less memory, about the size of its audio file.
- The desktop app loads audio faster.
- When you drag the bar under the tracks lower, the track overviews grow to fill the track list.
- In the Classic theme, panel titles, the M and S buttons, the panel switches, disabled menu items and the dividers between panes also look classic. The bar that you can drag is raised.

### Fixed

- **Help → User guide and shortcuts** shows the recording keys and controller buttons that you set in the settings, not the defaults.
- The pointer on a track's number is no longer jagged at high display scaling.

## 2.0.0-alpha.13 — 2026-11-30

### Added

- Menus show a check mark on the left of commands that switch something on or off, such as **Record**, **Mute track** and **Solo track**.
- In the web version, **Help → Where data is stored** explains where the browser keeps your data.
- Drag a track's number up or down to change the track order.

### Changed

- New projects start with a Shift of −0.1 tick, as in the original woslicer, so slices keep the start of each attack.
- Menus, messages and help use shorter, plainer text, and the four languages use the same terms.

### Fixed

- In the Classic theme, the window Close button looks pressed while you press it.

## 2.0.0-alpha.12 — 2026-11-30

### Fixed

- Markers before the audio start, for example with the original Shift of −0.1, no longer make the export fail: their slices begin with silence. Pasting from the BMSE clipboard keeps these markers.
- The + and − buttons of number boxes move to the next multiple of the step, as the mouse wheel does.

## 2.0.0-alpha.11 — 2026-11-30

### Added

- Drag the ruler or the track overview to move the view; drag up to zoom in and down to zoom out. The scrollbar under the waveform is removed.
- Drag the bar under the tracks to change the height of the track list.
- A Classic theme with the gray, beveled controls of classic Windows.

### Changed

- The timeline without audio, also before the audio starts, shows a checkerboard; red lines mark where the audio starts and ends.
- Buttons keep the arrow pointer, and the waveform shows a crosshair that stays sharp on high-DPI screens.
- **Tools → Settings** holds the theme and language, which moved out of the toolbar, and the input settings.
- Marker heads and Markers panel cells show the link by shape: a circle for a marker of one track, a diamond for a linked marker.
- The light and dark themes have clearer text, and their colors stay distinct for color-blind users. The light theme is lighter.

### Fixed

- The controller's View button icon is drawn complete.

## 2.0.0-alpha.10 — 2026-11-28

### Before upgrading

- Versions before 2.0 cannot open projects saved by this version, and their recovery data is not restored. Save open work first.

### Added

- Several audio tracks in a project, each with its own audio, markers and output settings. Add tracks from the **Track** menu or drop audio files on the window.
- Playback mixes all tracks. Each track has a gain slider, mute and solo.
- Linked markers: with **Share markers across tracks** on, markers are added, moved and removed on every track together.
- With several tracks, **Export all slices** opens a window to choose which track is cut at which markers.
- Command wheel: hold LT or R, point at a command and release.
- **Tools → Input settings** changes the keyboard and controller bindings and the wheel commands.
- The BPM of the first audio in a project is detected.
- The mouse wheel changes the number box under the pointer.

### Changed

- The timeline has no 256-measure limit. Exporting `.wos` keeps the first 256 measures.
- Controller buttons follow common game conventions: A adds a marker, X toggles it, Y previews and RT plays.

### Fixed

- The window no longer stalls while a long audio file loads.

## 1.2.0 — 2026-11-25

### Added

- Record markers with keyboard, Xbox or YuanCon controls, with seeking and playback-speed controls.
- Save marker key numbers 1–7 and chords in `.wosdx` projects.
- Import FLAC, MP3, AAC-LC, ALAC and AIFF, including supported audio in MKV/MKA files.
- Keep higher-precision source samples during editing. WAV export remains 16-bit PCM.

## 1.1.1 — 2026-11-21

### Fixed

- Menus and controller input remain available while audio loads. Parameter and marker edits made during loading are preserved.
- Playback controls remain available for the current audio while replacement audio loads.
- Switching interface languages uses the correct fonts and keeps the menu bar height consistent.

### Changed

- Shorter, consistent interface labels and help text in English, Chinese, Japanese and Korean.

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
