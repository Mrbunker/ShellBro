use block2::RcBlock;
use objc2::{
    rc::Retained,
    runtime::{AnyObject, ProtocolObject},
    sel, MainThreadMarker,
};
use objc2_app_kit::{
    NSMenu, NSMenuDidAddItemNotification, NSMenuDidBeginTrackingNotification,
    NSMenuDidChangeItemNotification, NSMenuDidEndTrackingNotification,
};
use objc2_foundation::{NSNotification, NSNotificationCenter, NSObjectProtocol};
use std::{
    cell::{Cell, RefCell},
    ptr::NonNull,
};

// WebCore's ContextMenuItemTagReload and WKMenuTarget's action. WKMenuDelegate
// is the delegate used by WebContextMenuProxyMac, including editable contexts.
const RELOAD_TAG: isize = 12;

thread_local! {
    static OBSERVERS: RefCell<Vec<Retained<ProtocolObject<dyn NSObjectProtocol>>>> = const { RefCell::new(Vec::new()) };
    static TRACKED_MENUS: RefCell<Vec<Retained<NSMenu>>> = const { RefCell::new(Vec::new()) };
    static FILTERING: Cell<bool> = const { Cell::new(false) };
}
#[derive(Clone, Copy)]
enum MenuEvent {
    Begin,
    Changed,
    End,
}
#[derive(Clone, Copy)]
struct ItemIdentity {
    reload: bool,
    webkit_action: bool,
    autofill: bool,
    separator: bool,
}

fn is_autofill(title: &str) -> bool {
    let title: String = title
        .chars()
        .filter(|character| !character.is_whitespace())
        .flat_map(char::to_lowercase)
        .collect();
    [
        "autofill",
        "自动填充",
        "自动填写",
        "自动填入",
        "自動填寫",
        "自動填充",
        "自動填入",
    ]
    .iter()
    .any(|prefix| title.starts_with(prefix))
}
fn keep_items(webkit_menu: bool, items: &[ItemIdentity]) -> Vec<bool> {
    if !webkit_menu && !items.iter().any(|item| item.webkit_action) {
        return vec![true; items.len()];
    }
    if let Some(reload) = items.iter().position(|item| item.reload) {
        return (0..items.len()).map(|index| index == reload).collect();
    }
    // Editable contexts have no Reload. Keep their editing commands, while
    // removing the system's Autofill entry and the separators it leaves behind.
    let mut keep: Vec<bool> = items.iter().map(|item| !item.autofill).collect();
    if keep.iter().all(|keep| *keep) {
        return keep;
    }
    let mut previous_separator = true;
    for (index, item) in items.iter().enumerate() {
        if !keep[index] {
            continue;
        }
        if item.separator && previous_separator {
            keep[index] = false;
        } else {
            previous_separator = item.separator;
        }
    }
    if let Some(last) = keep.iter().rposition(|keep| *keep) {
        if items[last].separator {
            keep[last] = false;
        }
    }
    keep
}
fn identities(menu: &NSMenu) -> Vec<ItemIdentity> {
    menu.itemArray()
        .iter()
        .map(|item| {
            let webkit_action = item.action() == Some(sel!(forwardContextMenuAction:));
            ItemIdentity {
                reload: webkit_action && item.tag() == RELOAD_TAG,
                webkit_action,
                autofill: is_autofill(&item.title().to_string()),
                separator: item.isSeparatorItem(),
            }
        })
        .collect()
}
fn has_webkit_delegate(menu: &NSMenu) -> bool {
    menu.delegate().is_some_and(|delegate| {
        let object: &AnyObject = (*delegate).as_ref();
        object.class().name().to_bytes() == b"WKMenuDelegate"
    })
}
fn is_tracked(menu: &NSMenu) -> bool {
    if TRACKED_MENUS.with(|menus| {
        menus
            .borrow()
            .iter()
            .any(|tracked| std::ptr::eq(&**tracked, menu))
    }) {
        return true;
    }
    // The parent is alive while AppKit is tracking this submenu; roots are also
    // retained in TRACKED_MENUS until the end-of-tracking notification.
    let mut parent = unsafe { menu.supermenu() };
    for _ in 0..16 {
        let Some(menu) = parent else {
            return false;
        };
        if TRACKED_MENUS.with(|menus| {
            menus
                .borrow()
                .iter()
                .any(|tracked| std::ptr::eq(&**tracked, &*menu))
        }) {
            return true;
        }
        parent = unsafe { menu.supermenu() };
    }
    false
}
fn filter_menu(menu: &NSMenu) {
    let items = menu.itemArray();
    let keep = keep_items(true, &identities(menu));
    for (index, item) in items.iter().enumerate() {
        if !keep[index] {
            menu.removeItem(&item);
        }
    }
}
fn handle_menu(menu: Retained<NSMenu>, event: MenuEvent) {
    if matches!(event, MenuEvent::End) {
        TRACKED_MENUS.with(|menus| {
            menus
                .borrow_mut()
                .retain(|tracked| !std::ptr::eq(&**tracked, &*menu))
        });
        return;
    }
    if FILTERING.with(|filtering| filtering.replace(true)) {
        return;
    }
    struct Guard;
    impl Drop for Guard {
        fn drop(&mut self) {
            FILTERING.with(|filtering| filtering.set(false));
        }
    }
    let _guard = Guard;
    match event {
        MenuEvent::Begin => {
            if !is_tracked(&menu)
                && !has_webkit_delegate(&menu)
                && !identities(&menu).iter().any(|item| item.webkit_action)
            {
                return;
            }
            TRACKED_MENUS.with(|menus| {
                let mut menus = menus.borrow_mut();
                if !menus.iter().any(|tracked| std::ptr::eq(&**tracked, &*menu)) {
                    menus.push(menu.clone());
                }
            });
        }
        MenuEvent::Changed if !is_tracked(&menu) => return,
        _ => {}
    }
    filter_menu(&menu);
}

pub fn install() {
    OBSERVERS.with(|observers| {
        if !observers.borrow().is_empty() {
            return;
        }
        let notifications = unsafe {
            [
                (NSMenuDidBeginTrackingNotification, MenuEvent::Begin),
                (NSMenuDidAddItemNotification, MenuEvent::Changed),
                (NSMenuDidChangeItemNotification, MenuEvent::Changed),
                (NSMenuDidEndTrackingNotification, MenuEvent::End),
            ]
        };
        for (name, event) in notifications {
            let callback = RcBlock::new(move |notification: NonNull<NSNotification>| {
                if MainThreadMarker::new().is_none() {
                    return;
                }
                let notification = unsafe { notification.as_ref() };
                let Some(object) = notification.object() else {
                    return;
                };
                if let Ok(menu) = object.downcast::<NSMenu>() {
                    handle_menu(menu, event);
                }
            });
            let token = unsafe {
                NSNotificationCenter::defaultCenter().addObserverForName_object_queue_usingBlock(
                    Some(name),
                    None,
                    None,
                    &callback,
                )
            };
            observers.borrow_mut().push(token);
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    fn item(reload: bool, webkit_action: bool, autofill: bool, separator: bool) -> ItemIdentity {
        ItemIdentity {
            reload,
            webkit_action,
            autofill,
            separator,
        }
    }
    #[test]
    fn reload_menu_removes_autofill_inserted_after_initial_filter() {
        let reload = item(true, true, false, false);
        assert_eq!(keep_items(false, &[reload]), [true]);
        assert_eq!(
            keep_items(false, &[reload, item(false, false, true, false)]),
            [true, false]
        );
    }
    #[test]
    fn editable_context_keeps_editing_commands_and_removes_autofill_and_unused_separator() {
        let items = [
            item(false, true, false, false),
            item(false, true, false, false),
            item(false, false, false, true),
            item(false, false, true, false),
        ];
        assert_eq!(keep_items(false, &items), [true, true, false, false]);
        assert_eq!(
            keep_items(true, &[item(false, false, true, false)]),
            [false]
        );
        assert_eq!(
            keep_items(false, &[item(false, false, true, false)]),
            [true]
        );
    }
    #[test]
    fn autofill_matches_system_titles_in_english_and_chinese() {
        for title in [
            "AutoFill",
            "Auto Fill…",
            "自动填充",
            "自動填寫",
            "Autofill Passwords",
        ] {
            assert!(is_autofill(title));
        }
        for title in ["Reload", "Copy", "填充颜色", "设置"] {
            assert!(!is_autofill(title));
        }
    }
}
