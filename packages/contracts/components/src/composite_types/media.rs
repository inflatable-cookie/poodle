//! Media kinds, presentation, and embed parsing.

use std::collections::BTreeMap;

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

const YOUTUBE_SHORT_HOSTS: &[&str] = &["youtu.be", "www.youtu.be"];
const YOUTUBE_MAIN_HOSTS: &[&str] = &[
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "music.youtube.com",
];
const YOUTUBE_NOCOOKIE_HOSTS: &[&str] = &["youtube-nocookie.com", "www.youtube-nocookie.com"];
const VIMEO_MAIN_HOSTS: &[&str] = &["vimeo.com", "www.vimeo.com", "m.vimeo.com"];
const VIMEO_PLAYER_HOSTS: &[&str] = &["player.vimeo.com"];
const AUDIOBOOM_HOSTS: &[&str] = &["audioboom.com", "www.audioboom.com", "embeds.audioboom.com"];

struct ParsedHttpUrl {
    normalized_url: String,
    host: String,
    port: Option<u16>,
    has_userinfo: bool,
    path: String,
    query: Option<String>,
    fragment: Option<String>,
}

struct ParsedIframeMarkup {
    attributes: BTreeMap<String, String>,
    ambiguous: bool,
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

        if trimmed.starts_with('<') && contains_ascii_case_insensitive(trimmed, "iframe") {
            let iframe = parse_iframe_markup(trimmed);
            let width = iframe
                .attributes
                .get("width")
                .and_then(|value| parse_dimension(value));
            let height = iframe
                .attributes
                .get("height")
                .and_then(|value| parse_dimension(value));

            if let Some(raw_src) = iframe.attributes.get("src") {
                let parsed_src = parse_http_url(raw_src, false)?;
                let matched = if iframe.ambiguous {
                    None
                } else {
                    match_known_provider(&parsed_src)
                };

                let embed = match matched {
                    Some((provider, id)) => Self::new(provider, id),
                    None => Self::new("generic", parsed_src.normalized_url.clone()),
                };

                return Some(
                    embed
                        .with_dimensions(width, height)
                        .with_original_embed(trimmed)
                        .with_original_url(parsed_src.normalized_url),
                );
            }

            return Some(
                Self::new("generic", trimmed)
                    .with_dimensions(width, height)
                    .with_original_embed(trimmed),
            );
        }

        if let Some(explicit_url) = parse_http_url(trimmed, false) {
            if let Some((provider, id)) = match_known_provider(&explicit_url) {
                return Some(
                    Self::new(provider, id).with_original_url(explicit_url.normalized_url),
                );
            }
            return Some(
                Self::new("generic", explicit_url.normalized_url.clone())
                    .with_original_url(explicit_url.normalized_url),
            );
        }

        if let Some(schemeless_url) = parse_http_url(trimmed, true) {
            if let Some((provider, id)) = match_known_provider(&schemeless_url) {
                return Some(
                    Self::new(provider, id).with_original_url(schemeless_url.normalized_url),
                );
            }
        }

        None
    }

    pub(crate) fn is_known_provider(provider: &str) -> bool {
        matches!(provider, "youtube" | "vimeo" | "audioboom")
    }

    pub(crate) fn preview_embed_url(&self) -> Option<String> {
        match self.provider.as_str() {
            "youtube" => {
                if !is_youtube_id(&self.id) {
                    return None;
                }
                let base = format!("https://www.youtube-nocookie.com/embed/{}", self.id);
                let start = self
                    .original_url
                    .as_deref()
                    .and_then(|url| parse_verified_provider_url(url, "youtube"))
                    .and_then(|url| extract_youtube_start_seconds(&url));
                Some(match start {
                    Some(seconds) => format!("{base}?start={seconds}"),
                    None => base,
                })
            }
            "vimeo" => {
                if !is_digits(&self.id) {
                    return None;
                }
                let base = format!("https://player.vimeo.com/video/{}", self.id);
                let verified = self
                    .original_url
                    .as_deref()
                    .and_then(|url| parse_verified_provider_url(url, "vimeo"));
                let hash = verified.as_ref().and_then(extract_vimeo_hash);
                let start_time = verified.as_ref().and_then(extract_vimeo_start_time);
                let with_hash = match hash {
                    Some(h) => format!("{base}?h={h}"),
                    None => base,
                };
                Some(match start_time {
                    Some(t) => format!("{with_hash}#t={t}"),
                    None => with_hash,
                })
            }
            "audioboom" => {
                if !is_digits(&self.id) {
                    return None;
                }
                Some(format!(
                    "https://embeds.audioboom.com/posts/{}/embed/v5",
                    self.id
                ))
            }
            _ => self
                .original_url
                .as_deref()
                .and_then(|url| parse_http_url(url, false))
                .map(|url| url.normalized_url),
        }
    }
}

fn parse_http_url(input: &str, allow_schemeless: bool) -> Option<ParsedHttpUrl> {
    let trimmed = input.trim();
    if trimmed.is_empty()
        || trimmed
            .chars()
            .any(|ch| ch.is_whitespace() || ch.is_ascii_control())
    {
        return None;
    }

    let (normalized_url, after_scheme, is_https) = if let Some(rest) = trimmed.strip_prefix("//") {
        if rest.starts_with('/') || rest.starts_with('\\') {
            return None;
        }
        (format!("https:{trimmed}"), rest, true)
    } else if has_url_scheme_prefix(trimmed) {
        if trimmed.len() >= 8
            && trimmed.is_char_boundary(8)
            && trimmed[..8].eq_ignore_ascii_case("https://")
        {
            (trimmed.to_owned(), &trimmed[8..], true)
        } else if trimmed.len() >= 7
            && trimmed.is_char_boundary(7)
            && trimmed[..7].eq_ignore_ascii_case("http://")
        {
            (trimmed.to_owned(), &trimmed[7..], false)
        } else {
            return None;
        }
    } else if allow_schemeless {
        let first = trimmed.as_bytes()[0];
        if matches!(first, b'/' | b'\\' | b'.' | b'?' | b'#') {
            return None;
        }
        (format!("https://{trimmed}"), trimmed, true)
    } else {
        return None;
    };

    let (before_hash, fragment) = match after_scheme.find('#') {
        Some(pos) => (
            &after_scheme[..pos],
            Some(after_scheme[pos + 1..].to_owned()),
        ),
        None => (after_scheme, None),
    };

    let (before_query, query) = match before_hash.find('?') {
        Some(pos) => (&before_hash[..pos], Some(before_hash[pos + 1..].to_owned())),
        None => (before_hash, None),
    };

    let (authority, path) = match before_query.find(['/', '\\']) {
        Some(pos) => (&before_query[..pos], before_query[pos..].to_owned()),
        None => (before_query, String::from("/")),
    };

    if authority.is_empty() {
        return None;
    }

    let (has_userinfo, hostport) = match authority.rfind('@') {
        Some(pos) => (true, &authority[pos + 1..]),
        None => (false, authority),
    };

    if hostport.is_empty() {
        return None;
    }

    let (host_raw, port) = if hostport.starts_with('[') {
        let close = hostport.find(']')?;
        let host = &hostport[..=close];
        let rest = &hostport[close + 1..];
        let port = if rest.is_empty() {
            None
        } else {
            let port_str = rest.strip_prefix(':')?;
            parse_normalized_port(port_str, is_https)?
        };
        (host, port)
    } else if let Some(colon) = hostport.find(':') {
        let host = &hostport[..colon];
        let port_str = &hostport[colon + 1..];
        let port = parse_normalized_port(port_str, is_https)?;
        (host, port)
    } else {
        (hostport, None)
    };

    if host_raw.is_empty()
        || host_raw
            .bytes()
            .any(|b| matches!(b, b'<' | b'>' | b'"' | b'\'' | b' ' | b'\\' | b'/' | b'?'))
    {
        return None;
    }

    Some(ParsedHttpUrl {
        normalized_url,
        host: host_raw.to_ascii_lowercase(),
        port,
        has_userinfo,
        path,
        query,
        fragment,
    })
}

fn parse_normalized_port(port_str: &str, is_https: bool) -> Option<Option<u16>> {
    if port_str.is_empty() {
        return Some(None);
    }
    if !port_str.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let port: u16 = port_str.parse().ok()?;
    let default_port = if is_https { 443 } else { 80 };
    if port == default_port {
        Some(None)
    } else {
        Some(Some(port))
    }
}

fn has_url_scheme_prefix(input: &str) -> bool {
    let Some(colon) = input.find(':') else {
        return false;
    };
    if colon == 0 {
        return false;
    }
    let scheme = &input.as_bytes()[..colon];
    if !scheme[0].is_ascii_alphabetic() {
        return false;
    }
    scheme[1..]
        .iter()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'+' | b'-' | b'.'))
}

fn parse_verified_provider_url(input: &str, provider: &str) -> Option<ParsedHttpUrl> {
    let url = parse_http_url(input, false)?;
    if !is_provider_host(&url, provider) {
        return None;
    }
    Some(url)
}

fn is_provider_host(url: &ParsedHttpUrl, provider: &str) -> bool {
    if url.port.is_some() || url.has_userinfo {
        return false;
    }
    let host = url.host.as_str();
    match provider {
        "youtube" => {
            YOUTUBE_SHORT_HOSTS.contains(&host)
                || YOUTUBE_MAIN_HOSTS.contains(&host)
                || YOUTUBE_NOCOOKIE_HOSTS.contains(&host)
        }
        "vimeo" => VIMEO_MAIN_HOSTS.contains(&host) || VIMEO_PLAYER_HOSTS.contains(&host),
        "audioboom" => AUDIOBOOM_HOSTS.contains(&host),
        _ => false,
    }
}

fn match_known_provider(url: &ParsedHttpUrl) -> Option<(&'static str, String)> {
    if url.port.is_some() || url.has_userinfo {
        return None;
    }

    let host = url.host.as_str();
    let segments = path_segments(&url.path);

    if YOUTUBE_SHORT_HOSTS.contains(&host) {
        if segments.len() == 1 && is_youtube_id(segments[0]) {
            return Some(("youtube", segments[0].to_owned()));
        }
        return None;
    }

    if YOUTUBE_MAIN_HOSTS.contains(&host) {
        if segments.len() == 1 && segments[0] == "watch" {
            let video_id = url.query.as_deref().and_then(|q| query_param(q, "v"))?;
            if is_youtube_id(&video_id) {
                return Some(("youtube", video_id));
            }
            return None;
        }
        if segments.len() == 2 && segments[0] == "embed" && is_youtube_id(segments[1]) {
            return Some(("youtube", segments[1].to_owned()));
        }
        return None;
    }

    if YOUTUBE_NOCOOKIE_HOSTS.contains(&host) {
        if segments.len() == 2 && segments[0] == "embed" && is_youtube_id(segments[1]) {
            return Some(("youtube", segments[1].to_owned()));
        }
        return None;
    }

    if VIMEO_MAIN_HOSTS.contains(&host) {
        if segments.len() == 1 && is_digits(segments[0]) {
            return Some(("vimeo", segments[0].to_owned()));
        }
        if segments.len() == 2 && is_digits(segments[0]) && is_vimeo_hash(segments[1]) {
            return Some(("vimeo", segments[0].to_owned()));
        }
        return None;
    }

    if VIMEO_PLAYER_HOSTS.contains(&host) {
        if segments.len() == 2 && segments[0] == "video" && is_digits(segments[1]) {
            return Some(("vimeo", segments[1].to_owned()));
        }
        return None;
    }

    if AUDIOBOOM_HOSTS.contains(&host) {
        if segments.len() >= 2 && segments[0] == "posts" {
            let post_id = extract_audioboom_post_id(segments[1])?;
            if segments.len() == 2 || segments[2] == "embed" {
                return Some(("audioboom", post_id.to_owned()));
            }
        }
        return None;
    }

    None
}

fn extract_youtube_start_seconds(url: &ParsedHttpUrl) -> Option<u32> {
    let query = url.query.as_deref()?;
    if let Some(start) = query_param(query, "start") {
        if let Some(seconds) = parse_unsigned_integer_seconds(&start) {
            return Some(seconds);
        }
    }
    if let Some(t) = query_param(query, "t") {
        return parse_duration_seconds(&t);
    }
    None
}

fn extract_vimeo_hash(url: &ParsedHttpUrl) -> Option<String> {
    if let Some(query) = url.query.as_deref() {
        if let Some(h) = query_param(query, "h") {
            return is_vimeo_hash(&h).then_some(h);
        }
    }

    if VIMEO_MAIN_HOSTS.contains(&url.host.as_str()) {
        let segments = path_segments(&url.path);
        if segments.len() == 2 && is_digits(segments[0]) && is_vimeo_hash(segments[1]) {
            return Some(segments[1].to_owned());
        }
    }

    None
}

fn extract_vimeo_start_time(url: &ParsedHttpUrl) -> Option<String> {
    let fragment = url.fragment.as_deref()?;
    let raw = fragment
        .strip_prefix("t=")
        .or_else(|| fragment.strip_prefix("T="))?;
    parse_duration_seconds(raw)?;
    Some(raw.to_ascii_lowercase())
}

fn parse_unsigned_integer_seconds(value: &str) -> Option<u32> {
    if value.is_empty() || !value.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    value.parse::<u32>().ok()
}

fn parse_duration_seconds(value: &str) -> Option<u32> {
    if value.is_empty() {
        return None;
    }
    if value.bytes().all(|b| b.is_ascii_digit()) {
        return value.parse::<u32>().ok();
    }

    let bytes = value.as_bytes();
    let mut index = 0;
    let mut total: u64 = 0;
    let mut stage: u8 = 0;
    let mut saw_part = false;

    while index < bytes.len() {
        let num_start = index;
        while index < bytes.len() && bytes[index].is_ascii_digit() {
            index += 1;
        }
        if index == num_start || index >= bytes.len() {
            return None;
        }
        let amount: u64 = value[num_start..index].parse().ok()?;
        let unit = bytes[index].to_ascii_lowercase();
        index += 1;

        let (next_stage, multiplier) = match unit {
            b'h' if stage < 1 => (1, 3600u64),
            b'm' if stage < 2 => (2, 60u64),
            b's' if stage < 3 => (3, 1u64),
            _ => return None,
        };
        stage = next_stage;
        saw_part = true;
        total = total.checked_add(amount.checked_mul(multiplier)?)?;
    }

    if !saw_part {
        return None;
    }
    u32::try_from(total).ok()
}

fn parse_iframe_markup(input: &str) -> ParsedIframeMarkup {
    let mut attributes = BTreeMap::new();
    let bytes = input.as_bytes();
    if bytes.len() < 7 || !bytes[..7].eq_ignore_ascii_case(b"<iframe") {
        return ParsedIframeMarkup {
            attributes,
            ambiguous: true,
        };
    }

    if let Some(&boundary) = bytes.get(7) {
        if !is_ascii_whitespace_byte(boundary) && boundary != b'>' && boundary != b'/' {
            return ParsedIframeMarkup {
                attributes,
                ambiguous: true,
            };
        }
    }

    let mut index = 7;
    let mut ambiguous = false;
    let mut self_closing = false;
    let mut closed_opening_tag = false;

    while index < bytes.len() {
        while index < bytes.len() && is_ascii_whitespace_byte(bytes[index]) {
            index += 1;
        }

        if index >= bytes.len() {
            ambiguous = true;
            break;
        }

        let b = bytes[index];
        if b == b'>' {
            index += 1;
            closed_opening_tag = true;
            break;
        }

        if b == b'/' {
            if bytes.get(index + 1) == Some(&b'>') {
                index += 2;
                self_closing = true;
                closed_opening_tag = true;
                break;
            }
            index += 1;
            continue;
        }

        let name_start = index;
        while index < bytes.len()
            && !is_ascii_whitespace_byte(bytes[index])
            && !matches!(bytes[index], b'=' | b'>' | b'/')
        {
            if matches!(bytes[index], b'"' | b'\'' | b'<') {
                ambiguous = true;
            }
            index += 1;
        }

        if index == name_start {
            ambiguous = true;
            break;
        }
        let name = input[name_start..index].to_ascii_lowercase();

        while index < bytes.len() && is_ascii_whitespace_byte(bytes[index]) {
            index += 1;
        }

        let mut value = String::new();
        if bytes.get(index) == Some(&b'=') {
            index += 1;
            while index < bytes.len() && is_ascii_whitespace_byte(bytes[index]) {
                index += 1;
            }

            if index >= bytes.len() {
                ambiguous = true;
                break;
            }

            let quote = bytes[index];
            if quote == b'"' || quote == b'\'' {
                index += 1;
                let value_start = index;
                let Some(rel_end) = bytes[value_start..].iter().position(|&c| c == quote) else {
                    ambiguous = true;
                    break;
                };
                let value_end = value_start + rel_end;
                value = decode_basic_html_entities(&input[value_start..value_end]);
                index = value_end + 1;
            } else {
                let value_start = index;
                while index < bytes.len()
                    && !is_ascii_whitespace_byte(bytes[index])
                    && bytes[index] != b'>'
                {
                    if matches!(bytes[index], b'"' | b'\'' | b'<' | b'=' | b'`') {
                        ambiguous = true;
                    }
                    index += 1;
                }
                if index == value_start {
                    ambiguous = true;
                    break;
                }
                value = decode_basic_html_entities(&input[value_start..index]);
            }
        }

        attributes.entry(name).or_insert(value);
    }

    if !closed_opening_tag {
        ambiguous = true;
    }

    if !ambiguous {
        let remainder = &input[index..];
        if self_closing {
            if !remainder.trim().is_empty() {
                ambiguous = true;
            }
        } else if !is_clean_iframe_tail(remainder) {
            ambiguous = true;
        }
    }

    if attributes.contains_key("srcdoc") {
        ambiguous = true;
    }

    ParsedIframeMarkup {
        attributes,
        ambiguous,
    }
}

fn is_clean_iframe_tail(remainder: &str) -> bool {
    let lower = remainder.to_ascii_lowercase();
    let Some(close_idx) = lower.find("</iframe") else {
        return false;
    };
    if remainder[..close_idx].contains('<') {
        return false;
    }
    let bytes = remainder.as_bytes();
    let mut index = close_idx + "</iframe".len();
    while index < bytes.len() && is_ascii_whitespace_byte(bytes[index]) {
        index += 1;
    }
    if bytes.get(index) != Some(&b'>') {
        return false;
    }
    remainder[index + 1..].trim().is_empty()
}

fn decode_basic_html_entities(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    let mut rest = value;
    while let Some(amp) = rest.find('&') {
        out.push_str(&rest[..amp]);
        let after = &rest[amp..];
        if let Some(semi) = after.find(';') {
            let entity = &after[..=semi];
            let decoded = if entity.eq_ignore_ascii_case("&amp;") {
                Some("&")
            } else if entity.eq_ignore_ascii_case("&quot;") {
                Some("\"")
            } else if entity.eq_ignore_ascii_case("&lt;") {
                Some("<")
            } else if entity.eq_ignore_ascii_case("&gt;") {
                Some(">")
            } else if entity.eq_ignore_ascii_case("&#39;") || entity.eq_ignore_ascii_case("&#x27;")
            {
                Some("'")
            } else {
                None
            };
            if let Some(replacement) = decoded {
                out.push_str(replacement);
                rest = &after[semi + 1..];
                continue;
            }
        }
        out.push('&');
        rest = &after[1..];
    }
    out.push_str(rest);
    out
}

fn path_segments(path: &str) -> Vec<&str> {
    if path.is_empty() || path == "/" {
        return Vec::new();
    }
    let without_leading = path.strip_prefix('/').unwrap_or(path);
    let normalized = without_leading.strip_suffix('/').unwrap_or(without_leading);
    if normalized.is_empty() {
        return Vec::new();
    }
    normalized.split('/').collect()
}

fn query_param(query: &str, key: &str) -> Option<String> {
    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (raw_k, raw_v) = pair.split_once('=').unwrap_or((pair, ""));
        if percent_decode_query_component(raw_k) == key {
            return Some(percent_decode_query_component(raw_v));
        }
    }
    None
}

fn percent_decode_query_component(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        match bytes[index] {
            b'+' => {
                out.push(b' ');
                index += 1;
            }
            b'%' if index + 2 < bytes.len() => {
                if let (Some(hi), Some(lo)) = (
                    decode_hex_nibble(bytes[index + 1]),
                    decode_hex_nibble(bytes[index + 2]),
                ) {
                    out.push((hi << 4) | lo);
                    index += 3;
                } else {
                    out.push(b'%');
                    index += 1;
                }
            }
            byte => {
                out.push(byte);
                index += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn decode_hex_nibble(byte: u8) -> Option<u8> {
    match byte {
        b'0'..=b'9' => Some(byte - b'0'),
        b'a'..=b'f' => Some(byte - b'a' + 10),
        b'A'..=b'F' => Some(byte - b'A' + 10),
        _ => None,
    }
}

fn extract_audioboom_post_id(segment: &str) -> Option<&str> {
    let digit_end = segment
        .find(|ch: char| !ch.is_ascii_digit())
        .unwrap_or(segment.len());
    if digit_end == 0 {
        return None;
    }
    let rest = &segment[digit_end..];
    if rest.is_empty() || rest.starts_with('-') {
        Some(&segment[..digit_end])
    } else {
        None
    }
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

fn contains_ascii_case_insensitive(haystack: &str, needle: &str) -> bool {
    let h = haystack.as_bytes();
    let n = needle.as_bytes();
    if n.is_empty() || h.len() < n.len() {
        return false;
    }
    h.windows(n.len()).any(|w| w.eq_ignore_ascii_case(n))
}

fn is_ascii_whitespace_byte(b: u8) -> bool {
    matches!(b, b' ' | b'\t' | b'\n' | b'\r' | 0x0c)
}

fn is_youtube_id(value: &str) -> bool {
    !value.is_empty()
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

fn is_digits(value: &str) -> bool {
    !value.is_empty() && value.bytes().all(|b| b.is_ascii_digit())
}

fn is_vimeo_hash(value: &str) -> bool {
    !value.is_empty() && value.len() <= 64 && value.bytes().all(|b| b.is_ascii_alphanumeric())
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

    #[test]
    fn allow_list_bypasses_never_match_known_providers() {
        let bypasses = [
            r#"<iframe src="https://example.invalid/x?u=youtube.com/embed/abc"></iframe>"#,
            r#"<iframe data-src="https://www.youtube.com/embed/abc" src="https://example.invalid/x"></iframe>"#,
            r#"<iframe src="https://www.youtube.com/embed/abc"></iframe><script>alert(1)</script>"#,
            r#"<iframe src="https://www.youtube.com/embed/abc" srcdoc="<p>injected</p>"></iframe>"#,
            "https://notyoutube.com/embed/abc",
            "https://youtube.com.example.invalid/watch?v=abc",
            "https://youtube.com@example.invalid/watch?v=abc",
        ];

        for input in bypasses {
            let parsed = ParsedEmbed::detect(input).expect(input);
            assert_eq!(parsed.provider, "generic", "input {input:?}");
        }
    }

    #[test]
    fn non_http_sources_fail_to_parse() {
        for input in [
            r#"<iframe src="javascript:alert(1)"></iframe>"#,
            r#"<iframe src="data:text/html,<script>alert(1)</script>"></iframe>"#,
            r#"<iframe src="ftp://example.invalid/video.mp4"></iframe>"#,
            r#"<iframe src=javascript:alert("1")></iframe>"#,
            r#"<iframe src=javascript:alert('1')></iframe>"#,
            r#"<iframe src=javascript:a=1></iframe>"#,
            r#"<iframe src=javascript:`1`></iframe>"#,
            r#"<iframe src=data:text/html,<script>alert(1)</script>></iframe>"#,
            r#"<iframe src=data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==></iframe>"#,
            r#"<iframe data-x=a=1 src=javascript:alert(1)></iframe>"#,
            "javascript:alert(1)",
            "data:text/html,<h1>hi</h1>",
            "ftp://example.invalid/video.mp4",
        ] {
            assert_eq!(ParsedEmbed::detect(input), None, "input {input:?}");
        }
    }

    #[test]
    fn iframe_attributes_are_case_insensitive_unquoted_and_first_duplicate_wins() {
        let unquoted = ParsedEmbed::detect(
            "<IFRAME SRC=https://www.youtube.com/embed/dQw4w9WgXcQ WIDTH=640 HEIGHT=360></IFRAME>",
        )
        .expect("unquoted iframe");
        assert_eq!(unquoted.provider, "youtube");
        assert_eq!(unquoted.id, "dQw4w9WgXcQ");
        assert_eq!((unquoted.width, unquoted.height), (Some(640), Some(360)));

        let first_bad = ParsedEmbed::detect(
            r#"<iframe src="https://example.invalid/x" src="https://www.youtube.com/embed/abc"></iframe>"#,
        )
        .expect("duplicate src");
        assert_eq!(first_bad.provider, "generic");

        let first_good = ParsedEmbed::detect(
            r#"<iframe src="https://www.youtube.com/embed/abc" src="https://example.invalid/x"></iframe>"#,
        )
        .expect("duplicate src");
        assert_eq!(first_good.provider, "youtube");
        assert_eq!(first_good.id, "abc");
    }

    #[test]
    fn accepted_url_forms_match_shared_rules() {
        for (input, provider, id) in [
            ("youtu.be/dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"),
            (
                "www.youtube.com/watch?v=dQw4w9WgXcQ",
                "youtube",
                "dQw4w9WgXcQ",
            ),
            (
                "https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=42s",
                "youtube",
                "dQw4w9WgXcQ",
            ),
            (
                "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
                "youtube",
                "dQw4w9WgXcQ",
            ),
            (
                r#"<iframe src="//www.youtube.com/embed/dQw4w9WgXcQ"></iframe>"#,
                "youtube",
                "dQw4w9WgXcQ",
            ),
            ("vimeo.com/76979871", "vimeo", "76979871"),
            (
                "https://www.vimeo.com/76979871/abc123xyz",
                "vimeo",
                "76979871",
            ),
            (
                r#"<iframe src="//player.vimeo.com/video/76979871?h=abc123xyz"></iframe>"#,
                "vimeo",
                "76979871",
            ),
            (
                "https://www.youtube.com/watch?%76=dQw4w9WgXcQ&t=%39%30",
                "youtube",
                "dQw4w9WgXcQ",
            ),
            ("audioboom.com/posts/8571234", "audioboom", "8571234"),
            (
                r#"<iframe src="//embeds.audioboom.com/posts/8571234/embed/v5"></iframe>"#,
                "audioboom",
                "8571234",
            ),
        ] {
            let parsed = ParsedEmbed::detect(input).expect(input);
            assert_eq!(parsed.provider, provider, "input {input:?}");
            assert_eq!(parsed.id, id, "input {input:?}");
            let original = parsed.original_url.as_deref().expect("original_url");
            assert!(
                original.starts_with("https://") || original.starts_with("http://"),
                "input {input:?} produced {original:?}"
            );
        }
    }
}
