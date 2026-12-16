# Changelog

**English** · [中文](CHANGELOG.zh-CN.md)

## 2.0.0-beta.7 — 2026-12-16

### Before upgrading

- The tap offset returns to 0. Calibrate the tap timing again one time.

### Added

- Help → Troubleshoot → Report a problem copies the diagnostics and opens the report form on GitHub in your language.

### Changed

- **Stop** moves the playhead back to where playback started. Press it again to move the playhead to the start.
- The tap offset stays on this device. It does not return to 0 when you close or open a project.
- **Calibrate tap timing** no longer opens a window. Playback starts with clicks on the grid of the project and with the audio off. You can pause, seek, change the playback rate and turn on the audio.
- During calibration, all inputs that add markers record a tap and do not add a marker: keys, controller buttons, YuanCon keys and the **Add marker** button.

### Fixed

- An export stops before it writes any file when two tracks would write file names that differ only in letter case, such as Kick_000.wav and kick_000.wav.
- If the timeline becomes shorter and ends before the cursor, the cursor moves to the new end. This can occur after you remove markers or a track.
- When the app restores your unsaved changes, the selected markers stay selected also when the current track is not the first track.
- At playback rates other than 1×, the tap offset no longer puts tapped markers too early or too late.
- At a high BPM, calibration no longer measures a long tap delay as a negative offset.
- If you hold down a key that adds markers, it adds only one marker.

## 2.0.0-beta.6 — 2026-12-13

### Before upgrading

- Custom key and controller bindings return to the defaults, because the controller layout changed.

### Added

- On a touch screen, two fingers on the waveform move the view, and a pinch zooms it.
- An empty timeline has a button that opens an audio file, or relinks the audio when its file is missing.
- On a touch screen, a long press on the waveform and then a drag select the markers in that range.
- The tap calibration window has a pad that you can tap with each click.
- On a touch screen, the **Controls** panel shows the finger actions of the area that you touched last.
- The right stick scrolls the view left and right. A full push held for 1.5 s scrolls faster.
- Hold LT and press another button for more commands, such as LT + D-pad ← or → to undo or redo. The guide and the **Controls** panel list them.
- In dialogs, LB and RB switch tabs, the right stick scrolls, and LT and RT scroll by a page.

### Changed

- The default toolbars show only the main commands and fit in one row. The menus and keys still have all commands, and **Customize toolbars** adds the others.
- At the first start, no panel is open, so the timeline has the full window.
- **Add marker** on the toolbar takes the playback position when you press it, not when you release it.
- On a touch screen, buttons, menu items, lists and sliders are larger.
- On the controller, LB and RB select the previous or next track, and LT + LB and LT + RB move the current track.
- Right stick up and down zoom, and a click on the right stick shows the whole timeline. Left stick up and down move the cursor by measures.
- View opens the command wheel, and LT + View opens the guide. LT + the right stick moves the playhead.
- When the cursor is out of view, zoom keeps the middle of the view in place.
- Linux: a .tar.zst with the program replaces the .deb and the AppImage. Its README.txt tells which packages to install.

### Fixed

- A finger drag on the ruler moves and zooms the view; the browser no longer stops it.
- A finger grabs a marker from farther away, and a tap that slides a little no longer moves the marker or adds another one.
- On a touch screen, a pinch no longer changes markers or zooms the page, and a pull at the top no longer reloads the page.
- On a touch screen, a tap on the ruler or the track overview no longer goes to the bar under the tracks, the waveform or the M and S buttons.
- A menu that is taller than the window scrolls.

## 2.0.0-beta.5 — 2026-12-07

### Before upgrading

- Earlier versions cannot open projects saved by this version.

### Added

- Toolbars: **Edit**, **Timing**, **Playback** and **Output**, which is hidden at first. They replace the row of BPM and grid and the playback strip. Items that do not fit go to the » list at the end of a toolbar.
- The list beside **Undo** and **Redo** on the toolbar undoes or redoes several steps at once.
- Each button of the default toolbars has an icon, also with the **Retro** icons.
- **View** shows or hides each toolbar. **View → Customize toolbars** sets the items of each toolbar, their order, the lines between them and what the buttons show.
- Right-click a toolbar to show or hide toolbars, or to hide the item under the pointer.
- **View → Lock toolbars** is on at first. When it is off, drag the grip at the start of a toolbar, or press ← and → on the grip, to change the order of the toolbars.
- On a toolbar, ← and → move between the buttons, and Tab goes to the next toolbar or field.
- **Edit → Delete selected markers** (Delete or Backspace) and **Edit → Quantize selected markers**.
- Alt+← and Alt+→ move the selected markers by one grid step, and Alt+Shift+← and Alt+Shift+→ move them by one tick.
- **Edit → Undo** and **Redo** name the change that they take back, such as **Undo Move markers**.
- **View → Snap to grid** and **View → Follow playhead**. These and **Stop** can have keys in **Tools → Settings**.
- **Fade-out** has a check box, as **Noise gate** has. A setting that is switched off keeps its value.
- The side panels that are open stay open after a restart.
- The power button in a track header, or **Track → Track on**, switches a track off. A track that is off frees its memory and does not play, but still exports. Switching it on reads its file again.
- While the current track is off, the other tracks play, and recording places markers on the current track.

### Changed

- The fade-out and the noise gate moved from the BPM row and the **Output** panel to the new **Slice processing** panel.
- A track that has played uses a third less memory.
- Removing a track frees its memory.

### Fixed

- When a project opens with the band lines switched on, the lines appear at once, also while the detection panel is closed.
- Band lines appear after a project with several tracks opens, and always show the audio of the current track.
- An export no longer stops without a message when another track loads its audio.
- Undo of new audio on a track brings back the earlier audio, not only its name and settings.
- Markers of a track whose audio is missing stay inside the length of the audio.

## 2.0.0-beta.4 — 2026-12-07

### Fixed

- Tooltips at the right edge of the window, such as those of the panel switches, are no longer squeezed into a narrow column: they move left and keep the width of their text.

## 2.0.0-beta.3 — 2026-12-07

### Changed

- Key caps, track numbers, ruler numbers, diagnostics, build details and license texts use a monospace font that comes with the app, so they look the same on all systems.

### Fixed

- Tooltips use the font of the app instead of the system font, so Chinese, Japanese and Korean text has the correct glyphs. In the Classic theme, tooltips are pale yellow, as in classic Windows.
- In a short window, a tall dialog no longer makes the main window scroll: the dialog stays in the window, and its content scrolls.
- In the Classic theme, scroll bars look as in classic Windows: wide, with arrow buttons and a raised box on a checkered track. The lists of selects have the same scroll bars.
- Number fields, such as BPM and Shift, no longer show a message of the browser, such as "Please enter a valid value", when the pointer is on them.
- In the web version, **Help → Where data is stored** closes with a click outside it or with Esc, as the other dialogs do.

## 2.0.0-beta.2 — 2026-12-06

### Added

- Retro icons for the Classic theme: the app icon on the window, the taskbar and the browser tab, the icons and the empty-state pictures in the main window, the controller buttons, the YuanCon turntable and keys, the mouse actions and key caps, the input devices in the status bar and the warning in confirmation dialogs. **Tools → Settings** chooses the icons separately from the theme.
- A **Controls** panel at the end of the side panels lists all the mouse actions and shortcuts of the area under the pointer, all the controller buttons, or, while **Record** is on, the controls of Record mode. It replaces the hints in the status bar.
- Tooltips on the buttons and controls tell what each one does.

### Changed

- **Edge detect** moved to the **Markers** panel: it makes rough markers and replaces the markers of the track.
- **Stop** also moves the playhead to the start.
- **Tools → Calibrate tap timing** (before: **Calibrate**) tells its purpose: markers that you tap in during playback land late, and the measured offset moves them earlier.
- In **Help → User guide and shortcuts**, the Record section comes after the shortcuts and has their layout.
- Clearer controller and YuanCon icons: one, two or three arrows show a light, full or long stick push, LB/RB and LT/RT have their own shapes, and the YuanCon keys are black and white as on the controller.
- The language menu lists the languages in the order of their language codes: English, 日本語, 한국어, 简体中文.
- The Classic theme is more compact: a lower title bar, smaller menus, lists, controls and panel switches, tighter panels, a classic prompt on the empty timeline, and a status bar of sunken panes.
- In the Classic theme, a maximized desktop window has no frame, as in classic Windows.
- Menus always show their access keys: underlined letters, or a letter in parentheses in Chinese, Japanese and Korean. The track menu has access keys too. Some letters changed, so that each letter is in the English name.

### Fixed

- A very narrow browser window no longer scrolls: the menu bar wraps to more rows, and a closed side panel leaves no empty space.
- The status bar no longer keeps showing a task after it ends, such as playback, band analysis or a canceled export.

## 2.0.0-beta.1 — 2026-12-04

### Before upgrading

- Earlier versions, also the 2.0 alphas, cannot open projects saved by this version, and recovery data of 1.x is not restored. Save open work first.

### Added

- Several audio tracks in a project, each with its own audio, markers and output settings. Add tracks from the **Track** menu or drop audio files on the window.
- Playback mixes all tracks. Each track has a gain slider, mute and solo.
- Drag a track's number up or down to change the track order.
- Collapse a track to its name line with the arrow before its name or **Track → Collapse track**.
- Drag the bar under the tracks to change the height of the track list. The track overviews grow to fill it.
- Linked markers: with **Share markers across tracks** on, markers are added, moved and removed on every track together. A linked marker has a diamond head.
- With several tracks, **Export all slices** opens a window to choose which track is cut at which markers.
- While audio decodes, its track shows a rough waveform of the decoded part.
- Drag the ruler or the track overview to move the view; drag up to zoom in and down to zoom out. The scrollbar under the waveform is removed.
- Command wheel: hold LT or R, point at a command and release.
- **Tools → Settings** changes the keyboard and controller bindings and the wheel commands.
- A Classic theme with the gray, beveled controls of classic Windows.
- Menus show a check mark on the left of commands that switch something on or off, such as **Record**, **Mute track** and **Solo track**.
- The **Project** menu has **Copy to BMSE clipboard** and **Paste from BMSE clipboard**.
- The BPM of the first audio in a project is detected.
- The mouse wheel changes the number box under the pointer.
- On the first start, the app asks for the language and selects the detected one.
- **Help → Troubleshoot** shows how much memory the audio of each track takes.
- In the web version, **Help → Where data is stored** explains where the browser keeps your data.

### Changed

- The timeline has no 256-measure limit. Exporting `.wos` keeps the first 256 measures.
- New projects start with a Shift of −0.1 tick, as in the original woslicer, so slices keep the start of each attack.
- Controller buttons follow common game conventions: A adds a marker, X toggles it, Y previews and RT plays.
- The timeline without audio, also before the audio starts, shows a checkerboard; red lines mark where the audio starts and ends.
- Buttons keep the arrow pointer, and the waveform shows a crosshair that stays sharp on high-DPI screens.
- The theme moved from the toolbar to **Tools → Settings**. The language moved to a globe button at the top right of the title bar, which lists each language in its own name.
- The light and dark themes have clearer text and clearer edges on text fields, lists and check boxes. Their colors stay distinct for color-blind users, and the light theme is lighter.
- The **Band detect** panel shows the line of each band beside its name, so you can tell the band lines on the timeline apart.
- Menus, messages and help use shorter, plainer text, and the four languages use the same terms.
- Audio takes less memory, and the desktop app loads audio faster.

### Fixed

- Markers before the audio start no longer make the export fail: their slices begin with silence. Pasting from the BMSE clipboard keeps these markers.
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
