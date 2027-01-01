#[derive(Clone, Debug, PartialEq)]
pub struct ServerEvent {
    pub event: String,
    pub data: String,
}

/// Reads the events in a `text/event-stream`, which comes in pieces.
#[derive(Default)]
pub struct EventReader {
    buffer: Vec<u8>,
    event: Option<String>,
    data: Vec<String>,
}

impl EventReader {
    /// The events that are whole with this piece.
    pub fn push(&mut self, piece: &[u8]) -> Vec<ServerEvent> {
        self.buffer.extend_from_slice(piece);
        let buffer = std::mem::take(&mut self.buffer);
        let mut events = Vec::new();
        let mut rest = &buffer[..];
        while let Some(at) = rest.iter().position(|byte| matches!(byte, b'\r' | b'\n')) {
            let end = match &rest[at..] {
                // can be half of \r\n
                [b'\r'] => break,
                [b'\r', b'\n', ..] => 2,
                _ => 1,
            };
            events.extend(self.line(&String::from_utf8_lossy(&rest[..at])));
            rest = &rest[at + end..];
        }
        self.buffer = rest.to_vec();
        events
    }

    fn line(&mut self, line: &str) -> Option<ServerEvent> {
        if line.is_empty() {
            let event = self.event.take().unwrap_or_else(|| "message".into());
            let data = std::mem::take(&mut self.data);
            return (!data.is_empty()).then(|| ServerEvent {
                event,
                data: data.join("\n"),
            });
        }
        let (field, value) = line.split_once(':').unwrap_or((line, ""));
        let value = value.strip_prefix(' ').unwrap_or(value);
        match field {
            "event" => self.event = Some(value.into()),
            "data" => self.data.push(value.into()),
            _ => {}
        }
        None
    }
}
