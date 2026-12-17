# Changelog

**English** · [中文](CHANGELOG.zh-CN.md)

## 2.0.0-rc.1 — 2026-12-17

### Before upgrading

- Version 1.x cannot open projects saved by this version, and recovery data of 1.x is not restored. Save open work first.
- The tap offset returns to 0. Calibrate the tap timing again one time.

### Added

- Several audio tracks in a project, each with its own audio, markers and output settings. Add tracks from the **Track** menu or drop audio files on the window.
- Playback mixes all tracks. Each track has a gain slider, mute and solo.
- Drag a track's number up or down to change the track order.
- Collapse a track to its name line with the arrow before its name or **Track → Collapse track**.
- Drag the bar under the tracks to change the height of the track list. The track overviews grow to fill it.
- The power button in a track header, or **Track → Track on**, switches a track off. A track that is off frees its memory and does not play, but still exports.
- Linked markers: with **Share markers across tracks** on, markers are added, moved and removed on every track together. A linked marker has a diamond head.
- With several tracks, **Export all slices** opens a window to choose which track is cut at which markers.
- While audio decodes, its track shows a rough waveform of the decoded part.
- An empty timeline has a button that opens an audio file, or relinks the audio when its file is missing.
- Drag the ruler or the track overview to move the view; drag up to zoom in and down to zoom out. The scrollbar under the waveform is removed.
- On a touch screen, two fingers on the waveform move the view, and a pinch zooms it. A long press and then a drag select the markers in that range.
- Toolbars replace the row of BPM and grid and the playback strip. **Edit**, **Timing** and **Playback** show the main commands in one row, and **Output** is hidden at first. Items that do not fit go to the » list at the end of a toolbar.
- **View** shows or hides each toolbar, also from a right-click on a toolbar. **View → Customize toolbars** sets the items of each toolbar, their order, the lines between them and what the buttons show.
- **View → Lock toolbars** is on at first. When it is off, drag the grip at the start of a toolbar to change the order of the toolbars.
- **Edit → Undo** and **Redo** name the change that they take back, such as **Undo Move markers**. The list beside them on the toolbar undoes or redoes several steps at once.
- **Edit → Delete selected markers** (Delete or Backspace) and **Edit → Quantize selected markers**.
- Alt+← and Alt+→ move the selected markers by one grid step, and Alt+Shift+← and Alt+Shift+→ move them by one tick.
- **View → Snap to grid** and **View → Follow playhead**. These and **Stop** can have keys in **Tools → Settings**.
- **Tools → Settings** changes the keyboard and controller bindings and the wheel commands.
- Command wheel: hold View or R, point at a command and release.
- Hold LT and press another button for more commands, such as LT + D-pad ← or → to undo or redo. The guide and the **Controls** panel list them.
- The right stick scrolls the view left and right. A full push held for 1.5 s scrolls faster.
- In dialogs, LB and RB switch tabs, the right stick scrolls, and LT and RT scroll by a page.
- A **Controls** panel lists the mouse actions and shortcuts of the area under the pointer, the finger actions on a touch screen, all the controller buttons, or the controls of Record mode. It replaces the hints in the status bar.
- Tooltips on the buttons and controls tell what each one does.
- A Classic theme with the gray, beveled controls of classic Windows, and retro icons for it. **Tools → Settings** chooses the icons separately from the theme.
- Menus show a check mark on the left of commands that switch something on or off, such as **Record**, **Mute track** and **Solo track**.
- The **Project** menu has **Copy to BMSE clipboard** and **Paste from BMSE clipboard**.
- The BPM of the first audio in a project is detected.
- The mouse wheel changes the number box under the pointer.
- **Fade-out** has a check box, as **Noise gate** has. A setting that is switched off keeps its value.
- The side panels that are open stay open after a restart.
- On the first start, the app asks for the language and selects the detected one.
- **Help → Troubleshoot** shows how much memory the audio of each track takes.
- **Help → Troubleshoot → Report a problem** copies the diagnostics and opens the report form on GitHub in your language.
- In the web version, **Help → Where data is stored** explains where the browser keeps your data.

### Changed

- The timeline has no 256-measure limit. Exporting `.wos` keeps the first 256 measures.
- New projects start with a Shift of −0.1 tick, as in the original woslicer, so slices keep the start of each attack.
- The timeline without audio, also before the audio starts, shows a checkerboard; red lines mark where the audio starts and ends.
- **Stop** moves the playhead back to where playback started. Press it again to move the playhead to the start.
- When the cursor is out of view, zoom keeps the middle of the view in place.
- **Edge detect** moved to the **Markers** panel: it makes rough markers and replaces the markers of the track.
- The fade-out and the noise gate moved to the new **Slice processing** panel.
- **Tools → Calibrate tap timing** (before: **Calibrate**) no longer opens a window. Playback starts with clicks on the grid of the project and with the audio off. You can pause, seek, change the playback rate and turn on the audio.
- During calibration, all inputs that add markers record a tap and do not add a marker: keys, controller buttons, YuanCon keys and the **Add marker** button.
- The tap offset stays on this device. It does not return to 0 when you close or open a project.
- Controller buttons follow common game conventions: A adds a marker, X toggles it, Y previews and RT plays. LB and RB select the previous or next track, and LT + LB and LT + RB move the current track.
- Right stick up and down zoom, and a click on the right stick shows the whole timeline. Left stick up and down move the cursor by measures.
- LT + View opens the guide, and LT + the right stick moves the playhead.
- On the controller, B closes the menu with one press. You no longer press the Menu button (≡) again to leave it.
- Clearer controller and YuanCon icons: one, two or three arrows show a light, full or long stick push.
- Menus always show their access keys. Some letters changed, so that each letter is in the English name.
- Buttons keep the arrow pointer, and the waveform shows a crosshair that stays sharp on high-DPI screens.
- The theme moved from the toolbar to **Tools → Settings**. The language moved to a globe button at the top right of the title bar, which lists each language in its own name.
- The light and dark themes have clearer text and clearer edges on text fields, lists and check boxes. Their colors stay distinct for color-blind users, and the light theme is lighter.
- The **Band detect** panel shows the line of each band beside its name, so you can tell the band lines on the timeline apart.
- At the first start, no panel is open, so the timeline has the full window.
- On a touch screen, buttons, menu items, lists and sliders are larger.
- Menus, messages and help use shorter, plainer text, and the four languages use the same terms.
- Audio takes less memory, and the desktop app loads audio faster.
- Linux: a .tar.zst with the program replaces the .deb and the AppImage. Its README.txt tells which packages to install.

### Fixed

- Markers before the audio start no longer make the export fail: their slices begin with silence. Pasting from the BMSE clipboard keeps these markers.
- At playback rates other than 1×, the tap offset no longer puts tapped markers too early or too late.
- At a high BPM, calibration no longer measures a long tap delay as a negative offset.
- If you hold down a key that adds markers, it adds only one marker.
- A finger grabs a marker from farther away, and a tap that slides a little no longer moves the marker or adds another one.
- On a touch screen, a pinch no longer changes markers or zooms the page, and a pull at the top no longer reloads the page.
- The window no longer stalls while a long audio file loads.
- A menu that is taller than the window scrolls.
- A very narrow browser window no longer scrolls: the menu bar wraps to more rows.
- In a short window, a tall dialog no longer makes the main window scroll: the dialog stays in the window, and its content scrolls.
- Number fields, such as BPM and Shift, no longer show a message of the browser, such as "Please enter a valid value", when the pointer is on them.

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
