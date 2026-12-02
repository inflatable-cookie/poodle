//! Media kinds, presentation, and embed parsing.

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MediaKind {
    Image,
    Audio,
    Video,
    Document,
    Embed,
    Pdf,
    Other,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum AspectRatio {
    /// Frame respects the media's intrinsic ratio (contract `data-aspect-ratio="auto"`).
    /// Web uses `aspect-ratio: auto`; with no real media in the Rust targets the frame
    /// falls back to the landscape default for placeholder sizing — see `is_auto()`.
    Auto,
    Square,
    Landscape,
    Portrait,
    Video,
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum MediaState {
    Ready,
    Loading,
    Error,
    Empty,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ParsedEmbed {
    pub provider: String,
    pub id: String,
    pub original_url: Option<String>,
    pub original_embed: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
}

impl ParsedEmbed {
    pub fn new(provider: impl Into<String>, id: impl Into<String>) -> Self {
        Self {
            provider: provider.into(),
            id: id.into(),
            original_url: None,
            original_embed: None,
            width: None,
            height: None,
        }
    }

    pub fn with_original_url(mut self, original_url: impl Into<String>) -> Self {
        self.original_url = Some(original_url.into());
        self
    }

    pub fn with_original_embed(mut self, original_embed: impl Into<String>) -> Self {
        self.original_embed = Some(original_embed.into());
        self
    }

    pub fn with_dimensions(mut self, width: Option<u32>, height: Option<u32>) -> Self {
        self.width = width;
        self.height = height;
        self
    }

    pub fn detect(input: &str) -> Option<Self> {
        let trimmed = input.trim();
        if trimmed.is_empty() {
            return None;
        }

        if trimmed.starts_with('<') && trimmed.contains("iframe") {
            let src = extract_attribute(trimmed, "src");
            let width = extract_attribute(trimmed, "width").and_then(parse_dimension);
            let height = extract_attribute(trimmed, "height").and_then(parse_dimension);

            return Some(
                src.and_then(Self::detect)
                    .unwrap_or_else(|| Self::new("generic", src.unwrap_or(trimmed)))
                    .with_dimensions(width, height)
                    .with_original_embed(trimmed)
                    .with_original_url_opt(src.map(str::to_owned)),
            );
        }

        if let Some(id) = extract_after(trimmed, "youtu.be/") {
            return Some(Self::new("youtube", id).with_original_url(trimmed));
        }

        if let Some(id) = extract_after(trimmed, "youtube.com/watch?v=") {
            return Some(Self::new("youtube", id).with_original_url(trimmed));
        }

        if let Some(id) = extract_after(trimmed, "youtube.com/embed/") {
            return Some(Self::new("youtube", id).with_original_url(trimmed));
        }

        if let Some(id) = extract_digits_after(trimmed, "vimeo.com/")
            .or_else(|| extract_digits_after(trimmed, "player.vimeo.com/video/"))
        {
            return Some(Self::new("vimeo", id).with_original_url(trimmed));
        }

        if let Some(id) = extract_digits_after(trimmed, "audioboom.com/posts/") {
            return Some(Self::new("audioboom", id).with_original_url(trimmed));
        }

        if is_probably_url(trimmed) {
            return Some(Self::new("generic", trimmed).with_original_url(trimmed));
        }

        None
    }

    fn with_original_url_opt(mut self, original_url: Option<String>) -> Self {
        self.original_url = original_url;
        self
    }
}

fn extract_after(input: &str, needle: &str) -> Option<String> {
    let start = input.find(needle)? + needle.len();
    let suffix = &input[start..];
    let id: String = suffix
        .chars()
        .take_while(|ch| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_')
        .collect();

    if id.is_empty() {
        None
    } else {
        Some(id)
    }
}

fn extract_digits_after(input: &str, needle: &str) -> Option<String> {
    let start = input.find(needle)? + needle.len();
    let suffix = &input[start..];
    let id: String = suffix
        .chars()
        .take_while(|ch| ch.is_ascii_digit())
        .collect();

    if id.is_empty() {
        None
    } else {
        Some(id)
    }
}

fn extract_attribute<'a>(input: &'a str, attribute: &str) -> Option<&'a str> {
    for quote in ['"', '\''] {
        let pattern = format!("{attribute}={quote}");
        if let Some(start) = input.find(&pattern) {
            let value_start = start + pattern.len();
            let suffix = &input[value_start..];
            if let Some(end) = suffix.find(quote) {
                return Some(&suffix[..end]);
            }
        }
    }

    None
}

// Match the web integer prefix within the range of native dimensions.
fn parse_dimension(value: &str) -> Option<u32> {
    let value = value.trim_start();
    let value = value.strip_prefix('+').unwrap_or(value);
    let end = value
        .find(|ch: char| !ch.is_ascii_digit())
        .unwrap_or(value.len());
    value[..end].parse().ok()
}

fn is_probably_url(input: &str) -> bool {
    (input.starts_with("http://") || input.starts_with("https://"))
        && !input.contains(char::is_whitespace)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn audioboom_post_urls_are_detected() {
        for input in [
            "https://audioboom.com/posts/8571234",
            " https://audioboom.com/posts/8571234-episode-one ",
        ] {
            let parsed = ParsedEmbed::detect(input).expect(input);
            assert_eq!(parsed.provider, "audioboom", "input {input:?}");
            assert_eq!(parsed.id, "8571234", "input {input:?}");
            assert_eq!(parsed.original_url.as_deref(), Some(input.trim()));
        }
    }

    #[test]
    fn known_provider_iframe_preserves_source_markup_and_dimensions() {
        let src = "https://embeds.audioboom.com/posts/8571234/embed/v5";
        let html = format!(r#"<iframe src="{src}" width="640" height="360"></iframe>"#);
        let parsed = ParsedEmbed::detect(&html).expect("iframe parses");
        assert_eq!(parsed.provider, "audioboom");
        assert_eq!(parsed.id, "8571234");
        assert_eq!(parsed.original_url.as_deref(), Some(src));
        assert_eq!(parsed.original_embed.as_deref(), Some(html.as_str()));
        assert_eq!((parsed.width, parsed.height), (Some(640), Some(360)));
    }

    #[test]
    fn audioboom_url_without_a_post_id_stays_generic() {
        let parsed = ParsedEmbed::detect("https://audioboom.com/posts/latest").expect("url");
        assert_eq!(parsed.provider, "generic");
    }
}
