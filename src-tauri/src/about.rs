//! Only the About dialog's project and credit links and the problem report forms can open an
//! external browser.

const CREDIT_LINKS: &str = include_str!("../../src/platform/about-links.json");
const REPORT_FORM: &str = include_str!("../../src/platform/report-form.json");
const BUILD_INFO: &str = include_str!(concat!(env!("OUT_DIR"), "/build-info.json"));
const LANGUAGES: &str = include_str!("../../src/i18n/languages.json");

fn string_field(json: &str, pointer: &str) -> Result<String, String> {
    let data: serde_json::Value = serde_json::from_str(json).map_err(|error| error.to_string())?;
    data.pointer(pointer)
        .and_then(serde_json::Value::as_str)
        .map(str::to_owned)
        .ok_or_else(|| "This build does not include this link".into())
}

/// `project` is the repository of this build. `report-<language>` is the problem report form of
/// an application language in that repository; `src/platform/report-form.json` gives its address
/// in the repository, for the app and the host. Any other identifier is a key of the bundled
/// credit links.
fn link_url(link: &str) -> Result<String, String> {
    if link == "project" {
        return string_field(BUILD_INFO, "/repositoryUrl");
    }
    if let Some(language) = link.strip_prefix("report-") {
        let manifest: serde_json::Value =
            serde_json::from_str(LANGUAGES).map_err(|error| error.to_string())?;
        let known = manifest["languages"]
            .as_array()
            .is_some_and(|entries| entries.iter().any(|entry| entry["id"] == language));
        if !known {
            return Err("Unknown report language".into());
        }
        let repository = string_field(BUILD_INFO, "/repositoryUrl")?;
        let form = string_field(REPORT_FORM, "/path")?;
        return Ok(repository + &form.replace("{language}", language));
    }
    string_field(CREDIT_LINKS, &format!("/{link}"))
}

#[tauri::command]
pub(crate) fn open_about_link(link: String) -> Result<(), String> {
    tauri_plugin_opener::open_url(link_url(&link)?, None::<&str>).map_err(|error| error.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renderer_cannot_supply_urls_paths_or_programs() {
        for input in [
            "https://example.org",
            "file:///C:/private.txt",
            "cmd.exe",
            "report-",
            "report-xx",
            "report-zh/../../x",
            "report-https://example.org",
        ] {
            assert!(link_url(input).is_err(), "{input}");
        }
    }

    #[test]
    fn credit_links_resolve_to_the_bundled_https_sites() -> Result<(), Box<dyn std::error::Error>> {
        let links: std::collections::BTreeMap<String, String> = serde_json::from_str(CREDIT_LINKS)?;
        for (id, expected) in links {
            let actual = link_url(&id)?;
            assert_eq!(actual, expected, "credit link {id}");
            let url: tauri::Url = actual.parse()?;
            assert_eq!(url.scheme(), "https");
            assert!(url.username().is_empty());
            assert!(url.password().is_none());
        }
        Ok(())
    }

    #[test]
    fn report_links_open_the_issue_form_of_the_language() {
        let Ok(repository) = link_url("project") else {
            return; // This build has no repository, so it has no report forms.
        };
        assert_eq!(
            link_url("report-zh"),
            Ok(format!("{repository}/issues/new?template=report-zh.yml"))
        );
    }
}
