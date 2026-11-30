//! Native browser controls must not take over editor input.

#[cfg(windows)]
pub fn disable_browser_controls(
    webview: tauri::webview::PlatformWebview,
) -> windows::core::Result<()> {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings3;
    use windows::core::Interface;

    // SAFETY: Tauri runs with_webview on the UI thread. The controller and its
    // settings remain valid for this callback; no COM handle leaves the thread.
    unsafe {
        let settings = webview.controller().CoreWebView2()?.Settings()?;
        // Debug builds keep the browser context menu for Shift+right-click → Inspect. The
        // initialization script in lib.rs still blocks a plain right click. Browser keys,
        // F12 included, stay off in both profiles.
        settings.SetAreDefaultContextMenusEnabled(cfg!(debug_assertions))?;
        settings
            .cast::<ICoreWebView2Settings3>()?
            .SetAreBrowserAcceleratorKeysEnabled(false)?;
    }
    Ok(())
}
