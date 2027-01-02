//! The icon in the tray: a click opens the window, and its menu quits.

use crate::keeper::{Event, Events};

pub const TITLE: &str = "JSMusicDB player";
const OPEN: &str = "Open";
const QUIT: &str = "Quit";

/// The icon of JSMusicDB, its width and height, as red, green, blue and alpha.
/// No larger than a tray needs.
fn icon() -> (Vec<u8>, u32) {
    const PART: usize = 4;
    let Ok(icon) = eframe::icon_data::from_png_bytes(include_bytes!("../assets/icon.png")) else {
        return (vec![0; 4], 1);
    };
    let width = icon.width as usize;
    let size = width / PART;
    let mut small = Vec::with_capacity(size * size * 4);
    for y in 0..size {
        for x in 0..size {
            let mut sums = [0_u32; 4];
            for at in 0..PART * PART {
                let pixel = ((y * PART + at / PART) * width + x * PART + at % PART) * 4;
                let alpha = u32::from(icon.rgba[pixel + 3]);
                for (sum, value) in sums.iter_mut().zip(&icon.rgba[pixel..pixel + 3]) {
                    *sum += u32::from(*value) * alpha;
                }
                sums[3] += alpha;
            }
            let alpha = sums[3];
            let colour = |sum: u32| sum.checked_div(alpha).unwrap_or(0) as u8;
            small.extend([colour(sums[0]), colour(sums[1]), colour(sums[2])]);
            small.push((alpha / (PART * PART) as u32) as u8);
        }
    }
    (small, size as u32)
}

#[cfg(target_os = "linux")]
mod system {
    use ksni::menu::StandardItem;
    use ksni::{Handle, MenuItem, ToolTip, TrayMethods};

    use super::{Event, Events, OPEN, QUIT, TITLE, icon};

    struct Item {
        events: Events,
    }

    impl Item {
        fn send(&self, event: Event) {
            let _ = self.events.send(event);
        }
    }

    impl ksni::Tray for Item {
        fn id(&self) -> String {
            "jsmusicdb-player".into()
        }

        fn title(&self) -> String {
            TITLE.into()
        }

        fn icon_pixmap(&self) -> Vec<ksni::Icon> {
            let (mut data, size) = icon();
            for pixel in data.as_chunks_mut::<4>().0 {
                pixel.rotate_right(1);
            }
            let size = size.cast_signed();
            vec![ksni::Icon {
                width: size,
                height: size,
                data,
            }]
        }

        fn tool_tip(&self) -> ToolTip {
            ToolTip {
                title: TITLE.into(),
                ..ToolTip::default()
            }
        }

        fn activate(&mut self, _x: i32, _y: i32, _token: Option<String>) {
            self.send(Event::Show);
        }

        fn menu(&self) -> Vec<MenuItem<Self>> {
            vec![
                StandardItem {
                    label: OPEN.into(),
                    activate: Box::new(|this: &mut Self, _| this.send(Event::Show)),
                    ..StandardItem::default()
                }
                .into(),
                StandardItem {
                    label: QUIT.into(),
                    activate: Box::new(|this: &mut Self, _| this.send(Event::Quit)),
                    ..StandardItem::default()
                }
                .into(),
            ]
        }

        fn tray_available(&self) {
            self.send(Event::HasTray(true));
        }

        fn tray_unavailable(&self, _reason: ksni::Error) -> bool {
            self.send(Event::HasTray(false));
            true
        }
    }

    pub struct Tray(Handle<Item>);

    impl Tray {
        /// The tray may come later than this program, when both start with the
        /// computer.
        pub async fn show(events: &Events) -> Option<Self> {
            let item = || Item {
                events: events.clone(),
            };
            if let Ok(handle) = item().spawn().await {
                let _ = events.send(Event::HasTray(true));
                return Some(Self(handle));
            }
            let _ = events.send(Event::HasTray(false));
            let waits = item().assume_sni_available(true).spawn().await;
            waits.ok().map(Self)
        }

        pub async fn hide(self) {
            self.0.shutdown().await;
        }
    }
}

/// Windows and macOS only have icons of the main thread, which waits for what
/// the user does with them. The rest runs on another.
#[cfg(not(target_os = "linux"))]
mod system {
    use std::sync::{Arc, OnceLock};

    use tray_icon::menu::{Menu, MenuEvent, MenuItem};
    use tray_icon::{
        Icon, MouseButton, MouseButtonState, TrayIcon, TrayIconBuilder, TrayIconEvent,
    };
    use winit::application::ApplicationHandler;
    use winit::event::WindowEvent;
    use winit::event_loop::{ActiveEventLoop, EventLoop, EventLoopProxy};
    use winit::window::WindowId;

    use super::{Event, Events, OPEN, QUIT, TITLE, icon};

    enum Order {
        Show(Events),
        Hide,
    }

    static MAIN: OnceLock<EventLoopProxy<Order>> = OnceLock::new();

    pub struct Tray;

    impl Tray {
        pub async fn show(events: &Events) -> Option<Self> {
            MAIN.get()?.send_event(Order::Show(events.clone())).ok()?;
            let _ = events.send(Event::HasTray(true));
            Some(Self)
        }

        pub async fn hide(self) {
            if let Some(main) = MAIN.get() {
                let _ = main.send_event(Order::Hide);
            }
        }
    }

    #[derive(Default)]
    struct Main {
        icon: Option<TrayIcon>,
    }

    fn build(events: &Events) -> Option<TrayIcon> {
        let (open, quit) = (
            MenuItem::new(OPEN, true, None),
            MenuItem::new(QUIT, true, None),
        );
        let menu = Menu::new();
        menu.append_items(&[&open, &quit]).ok()?;
        let quits = quit.id().clone();
        let chosen = events.clone();
        let choose = move |event: MenuEvent| {
            let _ = chosen.send(if event.id == quits {
                Event::Quit
            } else {
                Event::Show
            });
        };
        MenuEvent::set_event_handler(Some(Arc::new(choose)));
        let clicked = events.clone();
        TrayIconEvent::set_event_handler(Some(move |event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let _ = clicked.send(Event::Show);
            }
        }));
        let (data, size) = icon();
        TrayIconBuilder::new()
            .with_icon(Icon::from_rgba(data, size, size).ok()?)
            .with_tooltip(TITLE)
            .with_menu(Box::new(menu))
            // on macOS a click opens the menu, as with other icons there
            .with_menu_on_left_click(cfg!(target_os = "macos"))
            .build()
            .ok()
    }

    impl ApplicationHandler<Order> for Main {
        fn resumed(&mut self, _: &ActiveEventLoop) {}

        fn window_event(&mut self, _: &ActiveEventLoop, _: WindowId, _: WindowEvent) {}

        fn user_event(&mut self, _: &ActiveEventLoop, order: Order) {
            self.icon = match order {
                Order::Show(events) => build(&events),
                Order::Hide => None,
            };
        }
    }

    /// Does `work` on another thread. It ends the program itself.
    pub fn beside_tray(work: impl FnOnce() + Send + 'static) {
        let mut builder = EventLoop::with_user_event();
        #[cfg(target_os = "macos")]
        {
            use winit::platform::macos::{ActivationPolicy, EventLoopBuilderExtMacOS};
            // no icon in the Dock: the window has one
            builder.with_activation_policy(ActivationPolicy::Accessory);
        }
        let Ok(main) = builder.build() else {
            return work();
        };
        let _ = MAIN.set(main.create_proxy());
        std::thread::spawn(work);
        let _ = main.run_app(&mut Main::default());
    }
}

#[cfg(target_os = "linux")]
mod main_thread {
    /// Does `work`: the tray of Linux needs no thread of its own.
    pub fn beside_tray(work: impl FnOnce() + Send + 'static) {
        work();
    }
}

#[cfg(target_os = "linux")]
pub use main_thread::beside_tray;
pub use system::Tray;
#[cfg(not(target_os = "linux"))]
pub use system::beside_tray;
