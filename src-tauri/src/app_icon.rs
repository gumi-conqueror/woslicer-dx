//! The icon of the main window: the standard icon or the retro icon of the classic theme. The
//! installer, the executable and its shortcuts always show the standard icon.

#[derive(Clone, Copy, Debug, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum AppIcon {
    Standard,
    Retro,
}

#[tauri::command]
pub(crate) fn set_app_icon(icon: AppIcon, window: tauri::WebviewWindow) -> Result<(), String> {
    show(&window, icon)
}

#[cfg(windows)]
impl AppIcon {
    /// The icon file. Its frames are drawn for 16 to 64 pixels, and one frame has 256 pixels.
    fn file(self) -> &'static [u8] {
        match self {
            AppIcon::Standard => include_bytes!("../icons/icon.ico"),
            AppIcon::Retro => include_bytes!("../icons/retro/icon.ico"),
        }
    }
}

/// Tauri gives a window one image, and Windows scales it to each icon size. This function gives
/// the small icon (Alt+Tab, Task Manager) and the large icon (taskbar) the frames of the icon
/// file for their sizes at the DPI of the window.
#[cfg(windows)]
fn show(window: &tauri::WebviewWindow, icon: AppIcon) -> Result<(), String> {
    use std::sync::{Mutex, PoisonError};
    use windows::Win32::Foundation::{LPARAM, WPARAM};
    use windows::Win32::UI::HiDpi::{GetDpiForWindow, GetSystemMetricsForDpi};
    use windows::Win32::UI::WindowsAndMessaging::{
        CreateIconFromResourceEx, DestroyIcon, HICON, ICON_BIG, ICON_SMALL, LR_DEFAULTCOLOR,
        SM_CXICON, SM_CXSMICON, SendMessageW, WM_SETICON,
    };
    /// The icons that this function gave to the window, as numbers because `HICON` is not
    /// `Send`. A window does not destroy its icons, so each call destroys those of the call before.
    static GIVEN: Mutex<Vec<isize>> = Mutex::new(Vec::new());

    let hwnd = window.hwnd().map_err(|error| error.to_string())?;
    // SAFETY: `hwnd` is the window of this command, and the command runs while it exists.
    let dpi = unsafe { GetDpiForWindow(hwnd) };
    let mut given = GIVEN.lock().unwrap_or_else(PoisonError::into_inner);
    let previous = std::mem::take(&mut *given);
    for (kind, metric) in [(ICON_SMALL, SM_CXSMICON), (ICON_BIG, SM_CXICON)] {
        // SAFETY: the function only reads system metrics.
        let size = unsafe { GetSystemMetricsForDpi(metric, dpi) };
        let frame = ico_frame(icon.file(), size).ok_or("The icon file has no frame")?;
        // SAFETY: `frame` is one complete PNG frame of the icon file. 0x30000 is the
        // version that the function requires.
        let handle = unsafe {
            CreateIconFromResourceEx(frame, true, 0x0003_0000, size, size, LR_DEFAULTCOLOR)
        }
        .map_err(|error| error.to_string())?;
        // SAFETY: the window keeps the icon until the next call of this function replaces it.
        unsafe {
            SendMessageW(
                hwnd,
                WM_SETICON,
                Some(WPARAM(kind as usize)),
                Some(LPARAM(handle.0 as isize)),
            );
        }
        given.push(handle.0 as isize);
    }
    for handle in previous {
        // SAFETY: this function created the icon, and the window no longer uses it. A
        // failure leaves one icon in memory, so the result is not important.
        let _ = unsafe { DestroyIcon(HICON(handle as *mut _)) };
    }
    Ok(())
}

/// The frame of an icon file for a size in pixels: the smallest frame that is at least as
/// large, else the largest frame. An icon file has a 6-byte header with the frame count at
/// byte 4, then a 16-byte entry for each frame: the width at byte 0 (0 means 256), the byte
/// count at byte 8 and the offset of the frame at byte 12.
#[cfg(windows)]
fn ico_frame(file: &[u8], size: i32) -> Option<&[u8]> {
    let count = usize::from(u16::from_le_bytes([*file.get(4)?, *file.get(5)?]));
    let frames = (0..count)
        .map(|index| {
            let entry = file.get(6 + 16 * index..6 + 16 * (index + 1))?;
            let width = match entry[0] {
                0 => 256,
                width => i32::from(width),
            };
            let field = |at: usize| {
                u32::from_le_bytes([entry[at], entry[at + 1], entry[at + 2], entry[at + 3]])
                    as usize
            };
            let (length, offset) = (field(8), field(12));
            Some((width, file.get(offset..offset.checked_add(length)?)?))
        })
        .collect::<Option<Vec<_>>>()?;
    frames
        .iter()
        .filter(|(width, _)| *width >= size)
        .min_by_key(|(width, _)| *width)
        .or_else(|| frames.iter().max_by_key(|(width, _)| *width))
        .map(|(_, frame)| *frame)
}

/// Tauri sets the window icon from one image. macOS windows have no icon.
#[cfg(not(windows))]
fn show(window: &tauri::WebviewWindow, icon: AppIcon) -> Result<(), String> {
    use tauri::Manager;
    let image = match icon {
        AppIcon::Standard => window.app_handle().default_window_icon().cloned(),
        AppIcon::Retro => Some(tauri::include_image!("./icons/retro/icon-128.png")),
    };
    match image {
        Some(image) => window.set_icon(image).map_err(|error| error.to_string()),
        None => Ok(()),
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    /// The frames of both icon files have 16, 24, 32, 48, 64 and 256 pixels. 20 and 40 are the
    /// small and large icon sizes at 125 % DPI. A PNG frame has its width at byte 16.
    #[test]
    fn each_icon_size_gets_its_frame_or_the_next_larger() -> Result<(), Box<dyn std::error::Error>>
    {
        for icon in [AppIcon::Standard, AppIcon::Retro] {
            for (size, width) in [
                (16, 16),
                (20, 24),
                (24, 24),
                (32, 32),
                (40, 48),
                (64, 64),
                (96, 256),
                (512, 256),
            ] {
                let frame = ico_frame(icon.file(), size).ok_or("no frame")?;
                assert_eq!(
                    frame.get(..8),
                    Some(&b"\x89PNG\r\n\x1a\n"[..]),
                    "{icon:?} {size}"
                );
                let actual = u32::from_be_bytes(frame.get(16..20).ok_or("short PNG")?.try_into()?);
                assert_eq!(actual, width, "{icon:?} {size}");
            }
        }
        Ok(())
    }
}
