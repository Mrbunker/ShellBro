#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod avatars;
mod site_settings;
#[cfg(target_os = "macos")]
mod native_scripts;
mod bookmarks;
mod browser;
mod browser_actions;
mod browser_bounds;
mod browser_state;
mod menu;
mod plugins;
mod url_policy;
mod user_agent;
mod window;
mod window_state;
use browser::{require_shell, BrowserVisibility};
use std::sync::atomic::AtomicBool;
use tauri::Manager;
fn main() {
    tauri::Builder::default()
        .register_uri_scheme_protocol("theme", |context, request| {
            plugins::resource(context.app_handle(), &request)
        })
        .manage(BrowserVisibility(AtomicBool::new(true)))
        .invoke_handler(tauri::generate_handler![
            site_settings::get_site_settings,
            site_settings::save_site_setting,
            site_settings::delete_site_setting,
            avatars::allow_avatar_files,
            user_agent::get_browser_ua,
            user_agent::get_browser_ua_config,
            user_agent::set_browser_ua,
            browser::navigate,
            browser::show_start,
            browser::set_browser_bounds,
            browser::set_browser_visible,
            browser::set_message_gap,
            browser::set_self_avatar,
            browser::get_open_mode,
            browser::set_open_mode,
            browser::get_history,
            bookmarks::get_bookmarks,
            bookmarks::save_bookmark,
            bookmarks::delete_bookmark,
            bookmarks::get_page_info,
            menu::show_browser_menu,
            menu::show_bookmarks_menu,
            browser::get_browser_status,
            browser_actions::browser_action,
            plugins::list_plugins,
            plugins::install_plugin,
            plugins::remove_plugin
        ])
        .setup(|app| {
            app.manage(browser_state::BrowserState::load(app.handle()));
            app.set_menu(menu::create(app.handle())?)?;
            window::create(app.handle())?;
            Ok(())
        })
        .on_menu_event(|app, event| menu::dispatch(app, event.id().as_ref()))
        .on_window_event(window::on_event)
        .build(tauri::generate_context!())
        .expect("无法启动 ShellBro")
        .run(|app, event| {
            #[cfg(target_os = "macos")]
            match event {
                tauri::RunEvent::Reopen {
                    has_visible_windows: false,
                    ..
                } => {
                    let _ = window::create(app);
                }
                tauri::RunEvent::ExitRequested {
                    code: None, api, ..
                } => api.prevent_exit(),
                _ => {}
            }
        });
}
