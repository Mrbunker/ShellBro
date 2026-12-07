pub fn replace(
    view: &tauri::Webview,
    marker: &'static str,
    source: String,
    main_frame_only: bool,
) -> Result<(), String> {
    view.with_webview(move |platform| unsafe {
        use objc2::MainThreadOnly;
        let page: &objc2_web_kit::WKWebView = &*platform.inner().cast();
        let controller = page.configuration().userContentController();
        // Retain an independent snapshot before clearing the controller, so
        // replacing one marker preserves other initialization scripts.
        let scripts: Vec<_> = controller
            .userScripts()
            .iter()
            .filter(|script| !script.source().to_string().starts_with(marker))
            .collect();
        controller.removeAllUserScripts();
        for script in scripts {
            controller.addUserScript(&script);
        }
        let script = objc2_web_kit::WKUserScript::initWithSource_injectionTime_forMainFrameOnly(
            objc2_web_kit::WKUserScript::alloc(
                objc2::MainThreadMarker::new().expect("WebView callback runs on main thread"),
            ),
            &objc2_foundation::NSString::from_str(&source),
            objc2_web_kit::WKUserScriptInjectionTime::AtDocumentStart,
            main_frame_only,
        );
        controller.addUserScript(&script);
    })
    .map_err(|error| error.to_string())
}
