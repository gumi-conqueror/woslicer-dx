# Changelog

**English** · [中文](CHANGELOG.zh-CN.md)

## 2.0.0-rc.1 — 2026-12-17

### Before upgrading

- Versions before 2.0.0-beta.5, also 1.x, cannot open projects saved by this version. Keep a copy of each project that you still edit in 1.x.
- Recovery data of 1.x and of the single-track 2.0 alphas is not restored. Save open work first.
- The desktop app uses the same data folder as 1.x.
- Key and controller bindings that you changed in 2.0.0-alpha.7 to 2.0.0-beta.5 return to the defaults, because the controller layout changed.
- The tap offset returns to 0. Calibrate the tap timing again one time.

### Added

- Several audio tracks in a project, each with its own audio, markers, detection and output settings. The **Track** menu and the right-click menu of a track add, rename, remove and move tracks. **Relink audio** moved to the **Track** menu.
- Click a track to edit it, or press Ctrl/Cmd+↑ and Ctrl/Cmd+↓. F2 or a double click on its name renames it, and Shift+M and Shift+S mute and solo it.
- Drop several audio files on the window, or choose several in **Track → Add audio track**, to add a track for each file. The first file goes to the current track when it has no audio. The desktop app can reopen dropped files later.
- Playback mixes all tracks. Each track has a gain slider and **M** (mute) and **S** (solo) buttons; mute wins over solo. Slice preview and recording use the current track.
- When you select another track during playback, playback continues from the same time.
- Drag a track's number up or down, or press Ctrl/Cmd+Shift+↑ and Ctrl/Cmd+Shift+↓, to change the track order.
- Collapse a track to its name line with the arrow before its name or **Track → Collapse track**.
- Drag the bar under the tracks to change the height of the track list. The track overviews grow to fill it.
- The power button in a track header, or **Track → Track on**, switches a track off. A track that is off frees its memory and does not play, but still exports; switching it on reads its file again. While the current track is off, the other tracks play, and recording still places markers on it.
- Removing a track frees its memory, and undo brings it back with its audio.
- Projects and recovery data keep every track, and the desktop app reopens the audio of each track. Recovery keeps the selected markers.
- Linked markers move and disappear together with their copies on the other tracks. **Edit → Link markers to all tracks** (L) links the selected markers, or all markers, to every other track, and **Unlink markers** (Shift+L) and **Relink markers at the same position** change the links. A marker of one track has a round head, and a linked marker a diamond head.
- **Edit → Share markers across tracks** is on at first, and a toolbar can show it as **Shared markers**. While it is on, new markers go to every track whose audio reaches them, a new track starts with linked copies of the current track's markers, and marker edits follow the links. While it is off, marker edits change the current track only.
- With several tracks, the **Markers** panel lists the markers of all tracks in time order, with one row for each position and one cell for each track. A click selects a cell, a double click adds its linked cells and a triple click the whole row. A middle click links or unlinks the selection. A right click goes to that marker on its track, and a double right click adds or removes the marker of that track. With more than eight tracks, the cells continue on a second line.
- With several tracks, **Export all slices** opens a window: each column is the audio of a track and each row a set of markers. When markers are linked on all tracks, one more row holds them. Check which audio is cut at which markers. By default, each track uses its own markers.
- Each track exports with its own output name and numbering. The export stops before it writes any file when two tracks would write the same file name, also when the names differ only in letter case.
- While audio decodes, its track shows a rough waveform of the decoded part.
- An empty timeline has a button that opens an audio file, or relinks the audio when its file is missing.
- Drag the ruler or the track overview, also with a finger, to move the view; drag up to zoom in and down to zoom out. The scrollbar under the waveform is removed.
- On a touch screen, two fingers on the waveform move the view, and a pinch zooms it. A long press and then a drag select the markers in that range.
- Toolbars replace the row of BPM and grid and the playback strip. **Edit**, **Timing** and **Playback** show the main commands in one row, each with an icon, and **Output** is hidden at first. The menus and keys still have all commands. Items that do not fit go to the » list at the end of a toolbar.
- **View** shows or hides each toolbar. A right-click on a toolbar does this too, or hides the item under the pointer. **View → Customize toolbars** sets the items of each toolbar, their order, the lines between them and what the buttons show.
- **View → Lock toolbars** is on at first. When it is off, drag the grip at the start of a toolbar, or press ← and → on the grip, to change the order of the toolbars.
- On a toolbar, ← and → move between the buttons, and Tab goes to the next toolbar or field.
- The **Add marker** button on the toolbar takes the playback position when you press it, not when you release it.
- **Edit → Undo** and **Redo** name the change that they take back, such as **Undo Move markers**. The list beside them on the toolbar undoes or redoes several steps at once.
- **Edit → Delete selected markers** (Delete or Backspace) and **Edit → Quantize selected markers**.
- Alt+← and Alt+→ move the selected markers by one grid step, and Alt+Shift+← and Alt+Shift+→ move them by one tick.
- **Edit → Copy the markers of the measure** and **Cut the markers of the measure** fill the clipboard of **Paste markers into the measure** (Ctrl/Cmd+F), which is now in the **Edit** menu too. The two new commands have no default keys. The status bar shows the result of each.
- **View → Snap to grid** and **View → Follow playhead**. These and **Stop** can have keys in **Tools → Settings**.
- **Tools → Settings** changes the keyboard and controller bindings for editing and recording, and the commands of up to four wheels. The settings stay on this device. A new binding takes its key from the command that had it.
- Command wheel: hold View or R, point at a command and release; a release in the middle runs nothing. A tap keeps the wheel open, and then the D-pad and the arrow keys move one slot at a time. The two default wheels hold commands such as undo, redo, the clipboard, saving and export. The wheel takes two thirds of the shorter side of the window.
- Hold LT and press another button for more commands, such as LT + D-pad ← or → to undo or redo. The guide and the **Controls** panel list them.
- The right stick scrolls the view left and right. A full push held for 1.5 s scrolls faster.
- In dialogs, LB and RB switch tabs, the right stick scrolls, and LT and RT scroll by a page.
- A **Controls** panel at the end of the side panels lists the mouse actions and shortcuts of the area under the pointer, the finger actions of the area that you touched last, all the controller buttons, or the controls of Record mode. It replaces the hints in the status bar.
- The user guide and the settings show keys as key caps, and the guide lists the mouse actions of each area with icons.
- Tooltips on the buttons and controls tell what each one does. They use the font of the app and keep the width of their text at the right edge of the window.
- A Classic theme with the gray, beveled controls of classic Windows, also on the scroll bars, panel titles, M and S buttons, panel switches, disabled menu items and dividers. Bars that you can drag are raised, tooltips are pale yellow, the window Close button looks pressed while you press it, and a maximized desktop window has no frame.
- The Classic theme is compact: a lower title bar, smaller menus, lists, controls and panel switches, tighter panels, a classic prompt on the empty timeline and a status bar of sunken panes.
- Retro icons for the Classic theme: the app icon on the window, the taskbar and the browser tab, the icons and empty-state pictures of the main window, the controller buttons, the YuanCon turntable and keys, the mouse actions and key caps, the input devices in the status bar and the warning in confirmation dialogs. **Tools → Settings** chooses the icons separately from the theme.
- Menus show a check mark on the left of commands that switch something on or off, such as **Record**, **Mute track** and **Solo track**.
- The **Project** menu has **Copy to BMSE clipboard** and **Paste from BMSE clipboard**.
- In a project without audio or markers, the tempo of the first audio is detected and set as the BPM.
- The mouse wheel changes the number box under the pointer. The wheel, the + and − buttons and the ↑ and ↓ keys go to the next multiple of the step: BPM 120.37 goes up to 120.4 and down to 120.3. Typed values keep their digits.
- **Fade-out** has a check box, as **Noise gate** has. A setting that is switched off keeps its value.
- The side panels that are open stay open after a restart.
- On the first start, the app asks for the language and selects the detected one.
- **Help → Troubleshoot** shows how much memory the audio of each track takes.
- **Help → Troubleshoot → Report a problem** copies the diagnostics and opens the report form on GitHub in your language.
- In the web version, **Help → Where data is stored** explains where the browser keeps your data. It closes with a click outside it or with Esc, as the other dialogs do.

### Changed

- The timeline has no 256-measure limit: it is as long as the longest audio or the last marker. When it gets shorter, a cursor after its end moves to the new end. **View → Show the whole timeline** (0) fits it in the window, and zooming out stops there.
- Exporting `.wos` keeps the first 256 measures and reports how many later markers it did not write.
- New projects start with a Shift of −0.1 tick, as in the original woslicer, so slices keep the start of each attack.
- The timeline without audio, also before the audio starts, shows a checkerboard; red lines mark where the audio starts and ends.
- **Stop** moves the playhead back to where playback started. Press it again to move the playhead to the start.
- When the cursor is out of view, zoom keeps the middle of the view in place.
- When keys or the controller move the cursor, the view glides to keep the cursor in the middle.
- **Edge detect** moved to the **Markers** panel: it makes rough markers and replaces the markers of the track.
- The fade-out and the noise gate moved from the BPM row and the **Output** panel to the new **Slice processing** panel.
- Opening audio replaces the audio of the current track only, and undo brings back the earlier audio.
- Band detection settings are saved in the project with each track, and changing them can be undone. Before, only recovery data kept them.
- Projects are saved in a new file version that keeps markers and output settings with each track. Projects of 1.x open as before and are upgraded when saved.
- Projects with several tracks or clips, or with trimmed audio, no longer open. 1.x opened them read-only.
- Recovery data of an earlier version is not restored, and the status bar says so. The app keeps the data and asks before new work replaces it. **Import legacy recovery data** is removed.
- Exported slice names drop dots and spaces at the end of the base name.
- Moving selected markers with a shortcut past the end of the audio stops them at the end, as dragging does. Before, the shortcut did nothing.
- **Tools → Calibrate tap timing** (before: **Calibrate**) no longer opens a window. A bar above the timeline has a pad that you can tap with each click. Playback starts with clicks on the grid of the project and with the audio off. You can pause, seek, change the playback rate and turn on the audio.
- During calibration, all inputs that add markers record a tap and do not add a marker: keys, controller buttons, YuanCon keys and the **Add marker** button.
- The tap offset stays on this device. It does not return to 0 when you close or open a project.
- The user guide tells what calibration does: markers that you tap in during playback land late, and the measured offset moves them earlier.
- Controller buttons follow common game conventions: A adds a marker, X toggles it, Y previews, B clears the selection and RT plays. The D-pad moves by grid steps and changes the grid. LB and RB select the previous or next track, and LT + LB and LT + RB move the current track.
- Push the left stick left or right lightly to move by ticks, or fully to move by grid steps; a full push speeds up, and after 1.5 s it moves by measures. Left stick up and down move by measures.
- Right stick up and down zoom, and a click on the right stick shows the whole timeline.
- LT + View opens the guide, and LT + the right stick moves the playhead.
- In Record mode, controller buttons that are not recording controls keep their editing functions, such as the command wheel and zoom. The recording keys are the same as before, and you can now change them.
- LT and RT respond to a light touch, so controllers with trigger stops work.
- On the controller, B closes the menu with one press. You no longer press the Menu button (≡) again to leave it.
- Clearer mouse, controller and YuanCon icons with filled bodies: one, two or three arrows show a light, full or long stick push, LB/RB and LT/RT have their own shapes, and the YuanCon keys are black and white as on the controller.
- Menus have lines between groups of commands and a new order. **Project** starts with **Open audio**, keeps the `.wos` commands together and ends with **Close project** (before: **Close**). **Edit** lists cut, copy and paste in that order. **Calibrate tap timing…** ends with an ellipsis, as the other commands that need more input.
- Menus always show their access keys: underlined letters, or a letter in parentheses in Chinese, Japanese and Korean. The track menu has access keys too. Some letters changed, so that each letter is in the English name.
- Shortcuts show Ctrl outside macOS and Cmd on macOS. Outside macOS, the Windows key no longer acts as Ctrl.
- Buttons keep the arrow pointer. The crosshair on the waveform and the pointer on a track's number stay sharp on high-DPI screens.
- The theme moved from the toolbar to **Tools → Settings**. The language moved to a globe button at the top right of the title bar, which lists each language in its own name: English, 日本語, 한국어, 简体中文.
- The light and dark themes have new colors: cool gray surfaces, an orange accent and a teal waveform. Text and the edges of text fields, lists and check boxes are clearer, the colors stay distinct for color-blind users, and the light theme is lighter.
- Key caps, track numbers, ruler numbers, diagnostics, build details and license texts use a monospace font that comes with the app, so they look the same on all systems.
- A level above 0 dB shows a plus sign, as in +3 dB.
- Every volume slider moves by 1 dB per mouse-wheel notch.
- The **Band detect** panel shows the line of each band beside its name, so you can tell the band lines on the timeline apart.
- At the first start, no panel is open, so the timeline has the full window.
- On a touch screen, buttons, menu items, lists and sliders are larger.
- Menus, messages and help use shorter, plainer text, and the four languages use the same terms.
- In **Help → User guide and shortcuts**, the Record section comes after the shortcuts and has their layout.
- Audio takes less memory: a track takes about a quarter less, and a third less again once it has played. In the desktop app, a track also saves about the size of its audio file, and audio loads faster.
- Linux: a .tar.zst with the program replaces the .deb and the AppImage. Its README.txt tells which packages to install.

### Fixed

- Markers before the audio start, for example with the original Shift of −0.1, no longer make the export fail: their slices begin with silence. Pasting from the BMSE clipboard keeps these markers.
- At playback rates other than 1×, the tap offset no longer puts tapped markers too early or too late.
- At a high BPM, calibration no longer measures a long tap delay as a negative offset.
- If you hold down a key that adds markers, it adds only one marker.
- A held stick or key no longer moves the cursor past the end of the timeline.
- A finger grabs a marker from farther away, and a tap that slides a little no longer moves the marker or adds another one.
- On a touch screen, a pinch no longer changes markers or zooms the page, and a pull at the top no longer reloads the page.
- On a touch screen, a tap on the ruler or the track overview no longer goes to the bar under the tracks, the waveform or the M and S buttons.
- The window no longer stalls while a long audio file loads.
- A menu that is taller than the window scrolls.
- A very narrow browser window no longer scrolls: the menu bar wraps to more rows, and a closed side panel leaves no empty space.
- In a short window, a tall dialog no longer makes the main window scroll: the dialog stays in the window, and its content scrolls.
- Number fields, such as BPM and Shift, no longer show a message of the browser, such as "Please enter a valid value", when the pointer is on them.
- The status bar no longer keeps showing a task after it ends, such as playback, band analysis or a canceled export.
- Band lines appear as soon as a project opens, also while the detection panel is closed, and with several tracks they show the audio of the current track.
- An export no longer stops without a message when another track loads its audio.
- Markers of a track whose audio is missing stay inside the length of the audio.
- **Help → User guide and shortcuts** shows the recording keys and controller buttons that you set in the settings, not the defaults.
- Commands that cannot act are unavailable: **Copy selected markers** without a selection, **Rename track** on a track without audio, and **Select previous track** and **Select next track** at the ends of the track list.
- Japanese and Korean: **Paste markers** no longer says that it pastes the selected markers.
- When saving a project, detection or a copy to the BMSE clipboard fails, the status bar names that action. It no longer reports a failed load.
- The website serves its icon at `/favicon.ico` and provides SVG and touch icons.
- The icon of the controller's View button is drawn complete.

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
