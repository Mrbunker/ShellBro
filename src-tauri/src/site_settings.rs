use crate::browser_state::BrowserState;
use serde::{Deserialize, Serialize};
use tauri::Manager;

const SCRIPT: &str = include_str!(concat!(env!("OUT_DIR"), "/site-css.js"));
const MOBILE_SCREEN: &str = include_str!(concat!(env!("OUT_DIR"), "/mobile-screen.js"));
fn enabled() -> bool {
    true
}
#[derive(Clone, Copy, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum UaMode {
    Inherit,
    Desktop,
    Mobile,
    Custom,
}
#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Rule {
    pub domain: String,
    #[serde(default)]
    pub css: String,
    #[serde(default)]
    pub inherit_css: bool,
    #[serde(default)]
    pub ua: String,
    #[serde(default)]
    pub ua_mode: Option<UaMode>,
    #[serde(default = "enabled")]
    pub enabled: bool,
    #[serde(default)]
    pub include_subdomains: bool,
}
impl Rule {
    pub fn ua_mode(&self) -> UaMode {
        self.ua_mode.unwrap_or(if self.ua.trim().is_empty() {
            UaMode::Inherit
        } else {
            UaMode::Custom
        })
    }
    pub fn normalize(mut self) -> Result<Self, String> {
        let value = self.domain.trim();
        let address = if value.contains("://") {
            value.to_owned()
        } else {
            format!("https://{value}")
        };
        let url = tauri::Url::parse(&address).map_err(|_| "请输入正确的域名或网址")?;
        if !matches!(url.scheme(), "http" | "https")
            || url.host_str().is_none()
            || !url.username().is_empty()
            || url.password().is_some()
            || url.host_str().unwrap().contains('*')
        {
            return Err("请输入正确的域名或 http/https 网址".into());
        }
        self.domain = url.host_str().unwrap().trim_end_matches('.').to_lowercase();
        if self.domain.is_empty() {
            return Err("请输入正确的域名或网址".into());
        }
        self.ua = self.ua.trim().to_owned();
        self.ua_mode = Some(self.ua_mode());
        if self.ua_mode() == UaMode::Custom && self.ua.is_empty() {
            return Err("请输入自定义 UA".into());
        }
        if self.ua.len() > 1024 || self.ua.contains(['\r', '\n', '\0']) {
            return Err("UA 不能包含换行，长度最多 1024 字节".into());
        }
        if self.css.len() > 262_144 {
            return Err("自定义 CSS 最大为 256KB".into());
        }
        Ok(self)
    }
}
fn matching<'a>(
    rules: &'a [Rule],
    url: &tauri::Url,
    applies: impl Fn(&Rule) -> bool,
) -> Option<&'a Rule> {
    if !matches!(url.scheme(), "http" | "https") {
        return None;
    }
    let host = url.host_str()?.trim_end_matches('.').to_lowercase();
    rules
        .iter()
        .filter(|rule| {
            rule.enabled
                && applies(rule)
                && (host == rule.domain
                    || (rule.include_subdomains && host.ends_with(&format!(".{}", rule.domain))))
        })
        .max_by_key(|rule| rule.domain.len())
}
pub fn custom_agent<'a>(rules: &'a [Rule], url: &tauri::Url) -> Option<&'a str> {
    let rule = matching(rules, url, |_| true)?;
    match rule.ua_mode() {
        UaMode::Inherit => None,
        UaMode::Desktop => Some(crate::user_agent::DESKTOP_SAFARI),
        UaMode::Mobile => Some(crate::user_agent::MOBILE_SAFARI),
        UaMode::Custom => (!rule.ua.is_empty()).then_some(rule.ua.as_str()),
    }
}
pub fn rules(app: &tauri::AppHandle) -> Vec<Rule> {
    app.state::<BrowserState>()
        .0
        .lock()
        .unwrap()
        .session
        .site_settings
        .clone()
}
pub fn agent_for_url(
    app: &tauri::AppHandle,
    config: &crate::user_agent::Configuration,
    url: &tauri::Url,
) -> Option<String> {
    if !crate::browser::is_home(app, url) && !crate::browser::is_history(app, url) {
        if let Some(agent) = custom_agent(&rules(app), url) {
            return Some(agent.to_owned());
        }
    }
    crate::user_agent::agent(config).map(str::to_owned)
}
fn dev_origin(app: &tauri::AppHandle) -> String {
    if tauri::is_dev() {
        if let Some(url) = &app.config().build.dev_url {
            return url.origin().ascii_serialization();
        }
    }
    String::new()
}
pub fn initialization_script(app: &tauri::AppHandle) -> String {
    format!(
        "{MOBILE_SCREEN}\n{SCRIPT}\nwindow.__shellBroMobileScreen.apply({});",
        serde_json::to_string(&dev_origin(app)).unwrap()
    )
}
fn page_style_script(rules: &[Rule], url: &tauri::Url, dev_origin: &str) -> String {
    let css = matching(rules, url, |rule| !rule.inherit_css)
        .map(|rule| rule.css.as_str())
        .unwrap_or_default();
    // Evaluation can be queued while the view navigates. Check the active
    // document before handing its stylesheet to the page.
    format!(
        "if (location.origin === {origin} && !({origin} === {dev} && (location.pathname === '/start.html' || location.pathname === '/history.html'))) {{ window.__shellBroMobileScreen.apply({dev}); window.__shellBroSiteStyles.apply({css}); }}",
        origin = serde_json::to_string(&url.origin().ascii_serialization()).unwrap(),
        dev = serde_json::to_string(dev_origin).unwrap(),
        css = serde_json::to_string(css).unwrap(),
    )
}
pub fn apply_page_styles(
    app: &tauri::AppHandle,
    view: &tauri::Webview,
    url: &tauri::Url,
) -> Result<(), String> {
    if !matches!(url.scheme(), "http" | "https")
        || crate::browser::is_home(app, url)
        || crate::browser::is_history(app, url)
    {
        return Ok(());
    }
    view.eval(page_style_script(&rules(app), url, &dev_origin(app)))
        .map_err(|error| error.to_string())
}
#[cfg(target_os = "macos")]
pub fn apply_loaded_agent(
    app: &tauri::AppHandle,
    view: &tauri::Webview,
    url: &tauri::Url,
) -> Result<(), String> {
    let value = agent_for_url(app, &crate::user_agent::load(app), url);
    let target = url.to_string();
    view.with_webview(move |platform| unsafe {
        let page: &objc2_web_kit::WKWebView = &*platform.inner().cast();
        if page
            .URL()
            .and_then(|url| url.absoluteString())
            .is_none_or(|url| url.to_string() != target)
        {
            return;
        }
        let previous = page.customUserAgent().map(|value| value.to_string());
        if previous != value {
            page.setCustomUserAgent(
                value
                    .as_deref()
                    .map(objc2_foundation::NSString::from_str)
                    .as_deref(),
            );
            page.reload();
        }
    })
    .map_err(|error| error.to_string())
}
pub async fn apply_before_navigation(
    app: &tauri::AppHandle,
    url: &tauri::Url,
) -> Result<(), String> {
    #[cfg(target_os = "macos")]
    if let Some(view) = app.get_webview("browser") {
        let value = agent_for_url(app, &crate::user_agent::load(app), url);
        let (tx, rx) = std::sync::mpsc::channel();
        view.with_webview(move |platform| unsafe {
            let page: &objc2_web_kit::WKWebView = &*platform.inner().cast();
            page.setCustomUserAgent(
                value
                    .as_deref()
                    .map(objc2_foundation::NSString::from_str)
                    .as_deref(),
            );
            let _ = tx.send(());
        })
        .map_err(|error| error.to_string())?;
        rx.recv().map_err(|error| error.to_string())?;
    }
    #[cfg(not(target_os = "macos"))]
    if let Some(view) = app.get_webview("browser") {
        let current = view.url().map_err(|error| error.to_string())?;
        let config = crate::user_agent::load(app);
        if agent_for_url(app, &config, &current) != agent_for_url(app, &config, url) {
            crate::user_agent::recreate_at(app, url.clone()).await?;
        }
    }
    Ok(())
}
pub async fn refresh_current(app: &tauri::AppHandle) -> Result<(), String> {
    let Some(view) = app.get_webview("browser") else {
        return Ok(());
    };
    let url = view.url().map_err(|error| error.to_string())?;
    #[cfg(target_os = "macos")]
    {
        apply_page_styles(app, &view, &url)?;
        apply_loaded_agent(app, &view, &url)?;
    }
    #[cfg(not(target_os = "macos"))]
    crate::user_agent::recreate_at(app, url).await?;
    Ok(())
}
#[tauri::command]
pub async fn get_site_settings(
    app: tauri::AppHandle,
    webview: tauri::Webview,
) -> Result<Vec<Rule>, String> {
    crate::require_shell(&webview)?;
    Ok(rules(&app))
}
fn upsert_rule(current: &[Rule], rule: &Rule, previous_domain: Option<&str>) -> Vec<Rule> {
    let index = previous_domain
        .and_then(|domain| current.iter().position(|item| item.domain == domain))
        .or_else(|| current.iter().position(|item| item.domain == rule.domain));
    let mut next: Vec<Rule> = current
        .iter()
        .enumerate()
        .filter_map(|(position, item)| {
            if Some(position) == index {
                Some(rule.clone())
            } else if item.domain == rule.domain || Some(item.domain.as_str()) == previous_domain {
                None
            } else {
                Some(item.clone())
            }
        })
        .collect();
    if index.is_none() {
        next.push(rule.clone());
    }
    next
}
#[tauri::command]
pub async fn save_site_setting(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    rule: Rule,
    previous_domain: Option<String>,
) -> Result<Rule, String> {
    crate::require_shell(&webview)?;
    let rule = rule.normalize()?;
    {
        let state = app.state::<BrowserState>();
        let mut state = state.0.lock().unwrap();
        let next = upsert_rule(
            &state.session.site_settings,
            &rule,
            previous_domain.as_deref(),
        );
        if next.len() > 100 {
            return Err("最多支持 100 个网站设置".into());
        }
        let old = std::mem::replace(&mut state.session.site_settings, next);
        if let Err(error) = state.session.save(&app) {
            state.session.site_settings = old;
            return Err(error);
        }
    }
    refresh_current(&app).await?;
    Ok(rule)
}
#[tauri::command]
pub async fn delete_site_setting(
    app: tauri::AppHandle,
    webview: tauri::Webview,
    domain: String,
) -> Result<(), String> {
    crate::require_shell(&webview)?;
    {
        let state = app.state::<BrowserState>();
        let mut state = state.0.lock().unwrap();
        let old = state.session.site_settings.clone();
        state
            .session
            .site_settings
            .retain(|item| item.domain != domain);
        if let Err(error) = state.session.save(&app) {
            state.session.site_settings = old;
            return Err(error);
        }
    }
    refresh_current(&app).await
}
#[cfg(test)]
mod tests {
    use super::*;
    fn rule(domain: &str, sub: bool) -> Rule {
        Rule {
            domain: domain.into(),
            css: "body{color:red}".into(),
            inherit_css: false,
            ua: "Agent".into(),
            ua_mode: None,
            enabled: true,
            include_subdomains: sub,
        }
    }
    #[test]
    fn updating_rules_keeps_order_and_renaming_removes_duplicates() {
        let current = vec![
            rule("a.com", false),
            rule("b.com", false),
            rule("c.com", false),
        ];
        let mut changed = current[0].clone();
        changed.enabled = false;
        let next = upsert_rule(&current, &changed, Some("a.com"));
        assert_eq!(
            next.iter()
                .map(|item| item.domain.as_str())
                .collect::<Vec<_>>(),
            vec!["a.com", "b.com", "c.com"]
        );
        assert!(!next[0].enabled);
        changed.domain = "c.com".into();
        let renamed = upsert_rule(&current, &changed, Some("a.com"));
        assert_eq!(
            renamed
                .iter()
                .map(|item| item.domain.as_str())
                .collect::<Vec<_>>(),
            vec!["c.com", "b.com"]
        );
        assert_eq!(upsert_rule(&current, &current[1], None), current);
        let added = upsert_rule(&current, &rule("d.com", false), None);
        assert_eq!(added.last().unwrap().domain, "d.com");
    }
    #[test]
    fn normalizes_hosts_and_rejects_invalid_user_agents() {
        let normalized = rule("https://EXAMPLE.com/path", false).normalize().unwrap();
        assert_eq!(normalized.domain, "example.com");
        assert!(rule("*.example.com", false).normalize().is_err());
        let mut bad = normalized;
        bad.ua = "x\r\nInjected: 1".into();
        assert!(bad.normalize().is_err());
    }
    #[test]
    fn custom_ua_precedence_and_empty_fallback() {
        let mut rules = vec![rule("example.com", true), rule("www.example.com", false)];
        rules[0].ua = "Parent/1".into();
        rules[1].ua = "Exact/1".into();
        let url = tauri::Url::parse("https://www.example.com").unwrap();
        assert_eq!(custom_agent(&rules, &url), Some("Exact/1"));
        rules[1].ua.clear();
        assert_eq!(custom_agent(&rules, &url), None);
        rules[1].enabled = false;
        assert_eq!(custom_agent(&rules, &url), Some("Parent/1"));
    }
    #[test]
    fn ua_presets_override_custom_cache_and_legacy_rules_migrate() {
        let url = tauri::Url::parse("https://example.com").unwrap();
        let mut rules = vec![rule("example.com", false)];
        rules[0].ua_mode = Some(UaMode::Desktop);
        assert_eq!(
            custom_agent(&rules, &url),
            Some(crate::user_agent::DESKTOP_SAFARI)
        );
        rules[0].ua_mode = Some(UaMode::Mobile);
        assert_eq!(
            custom_agent(&rules, &url),
            Some(crate::user_agent::MOBILE_SAFARI)
        );
        rules[0].ua_mode = Some(UaMode::Inherit);
        assert_eq!(custom_agent(&rules, &url), None);
        let legacy: Rule =
            serde_json::from_str(r#"{"domain":"example.com","ua":"Legacy/1"}"#).unwrap();
        assert_eq!(legacy.ua_mode(), UaMode::Custom);
        assert_eq!(legacy.normalize().unwrap().ua_mode, Some(UaMode::Custom));
    }
    #[test]
    fn specificity_subdomains_and_disable_follow_site_boundaries() {
        let mut rules = vec![rule("example.com", true), rule("www.example.com", false)];
        assert_eq!(
            matching(
                &rules,
                &tauri::Url::parse("https://www.example.com").unwrap(),
                |_| true
            )
            .unwrap()
            .domain,
            "www.example.com"
        );
        assert!(matching(
            &rules,
            &tauri::Url::parse("https://notexample.com").unwrap(),
            |_| true
        )
        .is_none());
        rules[1].enabled = false;
        assert_eq!(
            matching(
                &rules,
                &tauri::Url::parse("https://www.example.com").unwrap(),
                |_| true
            )
            .unwrap()
            .domain,
            "example.com"
        );
        rules[0].include_subdomains = false;
        assert!(matching(
            &rules,
            &tauri::Url::parse("https://www.example.com").unwrap(),
            |_| true
        )
        .is_none());
    }
    #[test]
    fn page_script_contains_only_effective_css_and_is_bound_to_the_origin() {
        let mut parent = rule("example.com", true);
        parent.css = "parent-css".into();
        let mut child = rule("www.example.com", false);
        child.inherit_css = true;
        child.css = "inactive-child-css".into();
        child.ua = "private-child-agent".into();
        let mut unrelated = rule("private.example.org", false);
        unrelated.css = "unrelated-css".into();
        let mut rules = vec![parent, child, unrelated];
        let url = tauri::Url::parse("https://www.example.com:8443/page").unwrap();
        let script = page_style_script(&rules, &url, "");
        assert!(script.starts_with("if (location.origin === \"https://www.example.com:8443\""));
        assert!(script.contains("parent-css"));
        for private in [
            "inactive-child-css",
            "private-child-agent",
            "private.example.org",
            "unrelated-css",
        ] {
            assert!(!script.contains(private));
        }
        assert_eq!(custom_agent(&rules, &url), Some("private-child-agent"));
        rules[0].css = "updated-parent-css".into();
        assert!(page_style_script(&rules, &url, "").contains("updated-parent-css"));
        rules[0].enabled = false;
        assert!(page_style_script(&rules, &url, "").contains("apply(\"\");"));
        rules[0].enabled = true;
        rules[1].inherit_css = false;
        rules[1].css.clear();
        assert!(page_style_script(&rules, &url, "").contains("apply(\"\");"));
    }
}
