//! The window. It shows the `State` that comes in on stdin, and writes each
//! `Ask` to stdout: see keeper.rs.

use std::io::{BufRead, Write};
use std::sync::mpsc::{Receiver, channel};
use std::time::Duration;

use eframe::egui::{
    self, Align, Button, CentralPanel, CollapsingHeader, Color32, Context, CornerRadius,
    FontFamily, FontId, Frame, Layout, Margin, RichText, Role, ScrollArea, Sense, Stroke,
    StrokeKind, TextEdit, TextStyle, Theme, Ui, UserAttentionType, ViewportBuilder,
    ViewportCommand, WidgetInfo, vec2,
};

use crate::error::{Error, Result};
use crate::keeper::{Ask, Device, Runs, State};
use crate::receiver::READY;
use crate::tray::TITLE;

const ACCENT: Color32 = Color32::from_rgb(0x1a, 0x5f, 0xb4);
const GOOD: Color32 = Color32::from_rgb(0x2e, 0xa0, 0x43);
const BUSY: Color32 = Color32::from_rgb(0xd0, 0x8a, 0x10);
const WRONG: Color32 = Color32::from_rgb(0xd0, 0x3a, 0x3a);

enum Incoming {
    State(Box<State>),
    /// The one that keeps the window is gone, or wants it closed.
    End,
}

fn ask(ask: &Ask) {
    if let Ok(line) = serde_json::to_string(ask) {
        let _ = writeln!(std::io::stdout(), "{line}");
    }
}

#[derive(Default)]
struct Form {
    server: String,
    name: String,
    password: String,
    open: bool,
}

struct Window {
    incoming: Receiver<Incoming>,
    state: Option<State>,
    /// As the user changes them, until they are saved.
    devices: Vec<Device>,
    form: Form,
}

/// A switch, as on a phone.
fn switch(ui: &mut Ui, on: bool, name: &str) -> bool {
    let size = vec2(36.0, 20.0);
    let (rect, response) = ui.allocate_exact_size(size, Sense::click());
    response.widget_info(|| WidgetInfo::selected(Role::Switch, ui.is_enabled(), on, name));
    let how = ui.ctx().animate_bool(response.id, on);
    let radius = rect.height() / 2.0;
    let off = Color32::from_gray(if ui.visuals().dark_mode { 90 } else { 150 });
    let track = if on { ACCENT } else { off };
    let painter = ui.painter();
    painter.rect_filled(rect, radius, track);
    if response.has_focus() {
        painter.rect_stroke(
            rect.expand(2.0),
            radius + 2.0,
            (2.0, ACCENT),
            StrokeKind::Outside,
        );
    }
    let x = egui::lerp((rect.left() + radius)..=(rect.right() - radius), how);
    painter.circle_filled(egui::pos2(x, rect.center().y), radius - 3.0, Color32::WHITE);
    response.clicked()
}

fn card<R>(ui: &mut Ui, content: impl FnOnce(&mut Ui) -> R) -> R {
    Frame::new()
        .fill(ui.visuals().faint_bg_color)
        .stroke(ui.visuals().widgets.noninteractive.bg_stroke)
        .corner_radius(CornerRadius::same(10))
        .inner_margin(Margin::same(12))
        .show(ui, |ui| {
            ui.set_width(ui.available_width());
            content(ui)
        })
        .inner
}

fn heading(ui: &mut Ui, text: &str) {
    ui.add_space(10.0);
    ui.label(RichText::new(text).strong());
}

/// A name with what it means below it, and a switch at the end.
fn setting(ui: &mut Ui, on: bool, name: &str, about: &str) -> bool {
    ui.horizontal(|ui| {
        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
            let clicked = switch(ui, on, name);
            ui.add_space(8.0);
            ui.with_layout(Layout::top_down(Align::Min), |ui| {
                ui.label(name);
                ui.label(RichText::new(about).small().weak());
            });
            clicked
        })
        .inner
    })
    .inner
}

fn main_button(text: &str) -> Button<'_> {
    Button::new(RichText::new(text).color(Color32::WHITE)).fill(ACCENT)
}

impl Window {
    fn take_in(&mut self, ctx: &Context) {
        while let Ok(incoming) = self.incoming.try_recv() {
            let state = match incoming {
                Incoming::State(state) => *state,
                Incoming::End => {
                    ctx.send_viewport_cmd(ViewportCommand::Close);
                    return;
                }
            };
            let before = self.state.as_ref();
            if before.is_none_or(|before| before.devices != state.devices) {
                self.devices.clone_from(&state.devices);
            }
            if before.is_none_or(|before| before.server != state.server) {
                self.form = Form {
                    server: state.server.clone(),
                    ..Form::default()
                };
            }
            if before.is_none()
                && let Some(dark) = state.dark
            {
                ctx.set_theme(if dark { Theme::Dark } else { Theme::Light });
            }
            if before.is_some_and(|before| before.front != state.front) {
                ctx.send_viewport_cmd(ViewportCommand::Minimized(false));
                ctx.send_viewport_cmd(ViewportCommand::Focus);
                ctx.send_viewport_cmd(ViewportCommand::RequestUserAttention(
                    UserAttentionType::Informational,
                ));
            }
            // signed in: the password is no longer needed
            if before.is_some_and(|before| before.busy) && !state.busy && state.error.is_empty() {
                self.form.password.clear();
                self.form.open = false;
            }
            self.state = Some(state);
        }
    }

    fn sign_in(&mut self, ui: &mut Ui) {
        let Form {
            server,
            name,
            password,
            ..
        } = &mut self.form;
        for (label, hint, text, secret) in [
            ("Address of your server", "music.local:16882", server, false),
            ("Name of your account", "", name, false),
            ("Password", "", password, true),
        ] {
            let label = ui.label(label);
            ui.add(
                TextEdit::singleline(text)
                    .hint_text(hint)
                    .password(secret)
                    .desired_width(f32::INFINITY),
            )
            .labelled_by(label.id);
            ui.add_space(4.0);
        }
        let form = &self.form;
        let complete = ![&form.server, &form.name, &form.password]
            .iter()
            .any(|text| text.trim().is_empty());
        let enter = ui.input(|input| input.key_pressed(egui::Key::Enter));
        let clicked = ui.add_enabled(complete, main_button("Sign in")).clicked();
        if complete && (clicked || enter) {
            ask(&Ask::SignIn {
                server: form.server.clone(),
                name: form.name.clone(),
                password: form.password.clone(),
            });
        }
    }

    fn device(ui: &mut Ui, device: &mut Device) {
        ui.checkbox(&mut device.chosen, &device.description);
        if !device.chosen {
            return;
        }
        ui.indent(&device.id, |ui| {
            let label = ui.label(RichText::new("Name under Play on").small().weak());
            ui.add(TextEdit::singleline(&mut device.name).desired_width(f32::INFINITY))
                .labelled_by(label.id);
            if !device.here {
                ui.label(RichText::new("This device is off now.").small().weak());
            } else if device.shared {
                ui.label(RichText::new("Shared with other programs.").small().weak());
            }
        });
    }

    fn devices(&mut self, ui: &mut Ui, state: &State) {
        if self.devices.is_empty() {
            ui.label("No audio device is found.");
        }
        // the ones with a player come first; a computer has many others
        let players = state.devices.iter().filter(|device| device.chosen).count();
        let (players, others) = self.devices.split_at_mut(players);
        for device in players.iter_mut() {
            Self::device(ui, device);
        }
        if players.is_empty() {
            for device in others {
                Self::device(ui, device);
            }
        } else if !others.is_empty() {
            let title = format!("Other devices ({})", others.len());
            CollapsingHeader::new(title)
                .id_salt("others")
                .show(ui, |ui| {
                    for device in others {
                        Self::device(ui, device);
                    }
                });
        }
        ui.add_space(6.0);
        let changed = self.devices != state.devices;
        ui.horizontal(|ui| {
            if ui.add_enabled(changed, main_button("Save")).clicked() {
                ask(&Ask::Devices(self.devices.clone()));
            }
            if ui.button("Look again").clicked() {
                ask(&Ask::Look);
            }
            if changed && state.runs == Runs::Yes {
                ui.label(RichText::new("Music that plays stops.").small().weak());
            }
        });
    }

    fn settings(ui: &mut Ui, state: &State) {
        if setting(
            ui,
            state.autostart,
            "Start with the computer",
            "Each time you sign in",
        ) {
            ask(&Ask::Autostart(!state.autostart));
        }
        ui.separator();
        if setting(
            ui,
            state.background,
            "Run in the background",
            "Apart from this window: the music goes on when you quit it",
        ) {
            ask(&Ask::Background(!state.background));
        }
        ui.separator();
        let about = if state.tray && !state.has_tray {
            "This desktop has no tray: closing the window quits it"
        } else {
            "Close or minimise the window, and an icon stays there"
        };
        if setting(ui, state.tray, "Minimise to the tray", about) {
            ask(&Ask::Tray(!state.tray));
        }
        ui.separator();
        let (name, about) = if state.packaged {
            (
                "Look for new versions",
                "You install the new package yourself",
            )
        } else {
            ("Update by itself", "Once nothing plays")
        };
        if setting(ui, state.auto_update, name, about) {
            ask(&Ask::AutoUpdate(!state.auto_update));
        }
    }

    fn status(ui: &mut Ui, state: &State) {
        let ready = state.devices.iter().any(|device| device.chosen);
        let (colour, text) = match state.runs {
            _ if state.server.is_empty() => (Color32::GRAY, "Sign in to your server"),
            _ if !ready => (Color32::GRAY, "Choose an audio device"),
            Runs::Yes if state.background => (GOOD, "It runs in the background"),
            Runs::Yes => (GOOD, "Ready: choose it in JSMusicDB, under Play on"),
            Runs::Waiting => (BUSY, "Connecting to your server"),
            Runs::Failed => (WRONG, "It does not run. It tries again by itself"),
            Runs::No => (Color32::GRAY, "It does not run"),
        };
        ui.horizontal(|ui| {
            let (rect, _) = ui.allocate_exact_size(vec2(10.0, 10.0), Sense::hover());
            ui.painter().circle_filled(rect.center(), 5.0, colour);
            ui.label(text);
            if state.busy {
                ui.spinner();
            }
        });
        if !state.says.is_empty() && !state.says.ends_with(READY) {
            ui.label(RichText::new(&state.says).small().weak());
        }
        if !state.newer.is_empty() {
            ui.horizontal(|ui| {
                ui.label(format!("Version {} is here", state.newer));
                if ui.button("Download").clicked() {
                    ask(&Ask::Download);
                }
            });
        }
        if !state.error.is_empty() {
            ui.colored_label(WRONG, &state.error);
        }
    }
}

impl eframe::App for Window {
    fn logic(&mut self, ctx: &Context, _: &mut eframe::Frame) {
        self.take_in(ctx);
        // to the tray: the window closes, and the icon there opens another
        let tray = self
            .state
            .as_ref()
            .is_some_and(|state| state.tray && state.has_tray);
        if tray && ctx.input(|input| input.viewport().minimized) == Some(true) {
            ctx.send_viewport_cmd(ViewportCommand::Close);
        }
        // not every system says so when the window is minimised
        ctx.request_repaint_after(Duration::from_secs(1));
    }

    fn ui(&mut self, ui: &mut Ui, _: &mut eframe::Frame) {
        // the scroll bar has a place of its own at the edge
        let frame = Frame::central_panel(ui.style()).inner_margin(Margin::ZERO);
        CentralPanel::default().frame(frame).show(ui, |ui| {
            let Some(state) = self.state.clone() else {
                ui.centered_and_justified(Ui::spinner);
                return;
            };
            ScrollArea::vertical().show(ui, |ui| {
                Frame::new().inner_margin(Margin::same(16)).show(ui, |ui| {
                    ui.horizontal(|ui| {
                        ui.heading(TITLE);
                        ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                            ui.label(RichText::new(&state.version).small().weak());
                        });
                    });
                    Self::status(ui, &state);
                    ui.add_enabled_ui(!state.busy, |ui| {
                        if state.server.is_empty() {
                            heading(ui, "Your server");
                            card(ui, |ui| self.sign_in(ui));
                            return;
                        }
                        heading(ui, "Audio devices");
                        card(ui, |ui| self.devices(ui, &state));
                        heading(ui, "How it runs");
                        card(ui, |ui| Self::settings(ui, &state));
                        heading(ui, "Your server");
                        card(ui, |ui| {
                            ui.horizontal(|ui| {
                                ui.label(&state.server);
                                ui.with_layout(Layout::right_to_left(Align::Center), |ui| {
                                    if ui.button("Sign in again").clicked() {
                                        self.form.open = !self.form.open;
                                    }
                                });
                            });
                            if self.form.open {
                                ui.add_space(8.0);
                                self.sign_in(ui);
                            }
                        });
                    });
                });
            });
        });
    }
}

/// Shows the window until it is closed.
pub fn show() -> Result<()> {
    let (to, incoming) = channel();
    let mut viewport = ViewportBuilder::default()
        .with_app_id("jsmusicdb-player")
        .with_inner_size([460.0, 700.0])
        .with_min_inner_size([360.0, 320.0]);
    if let Ok(icon) = eframe::icon_data::from_png_bytes(include_bytes!("../assets/icon.png")) {
        viewport = viewport.with_icon(icon);
    }
    let options = eframe::NativeOptions {
        viewport,
        ..eframe::NativeOptions::default()
    };
    eframe::run_native(
        TITLE,
        options,
        Box::new(|creation| {
            let ctx = creation.egui_ctx.clone();
            ctx.all_styles_mut(|style| {
                style.spacing.item_spacing = vec2(8.0, 6.0);
                style.spacing.button_padding = vec2(10.0, 5.0);
                for (text, size) in [
                    (TextStyle::Small, 12.0),
                    (TextStyle::Body, 14.0),
                    (TextStyle::Button, 14.0),
                    (TextStyle::Heading, 20.0),
                ] {
                    let font = FontId::new(size, FontFamily::Proportional);
                    style.text_styles.insert(text, font);
                }
                style.visuals.weak_text_alpha = 0.8;
            });
            for (theme, text, edge) in [(Theme::Dark, 200, 90), (Theme::Light, 40, 170)] {
                ctx.style_mut_of(theme, |style| {
                    // a field without an edge is hardly there
                    style.visuals.widgets.inactive.bg_stroke =
                        Stroke::new(1.0, Color32::from_gray(edge));
                    style.visuals.widgets.noninteractive.fg_stroke.color = Color32::from_gray(text);
                });
            }
            std::thread::spawn(move || {
                for line in std::io::stdin()
                    .lock()
                    .lines()
                    .map_while(std::result::Result::ok)
                {
                    if let Ok(state) = serde_json::from_str(&line) {
                        let _ = to.send(Incoming::State(Box::new(state)));
                        ctx.request_repaint();
                    }
                }
                let _ = to.send(Incoming::End);
                ctx.request_repaint();
            });
            Ok(Box::new(Window {
                incoming,
                state: None,
                devices: Vec::new(),
                form: Form::default(),
            }))
        }),
    )
    .map_err(|error| Error::new(format!("The window does not open: {error}.")))
}
