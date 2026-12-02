//! FileUpload pure validation and the single-file read payload (g15.007).
//!
//! Mirrors `isAcceptedFileType` / `validateUploadFile` in
//! `packages/core/src/file-upload.ts` so a rejected file means the same thing
//! on every target. GPUI 0.2.2's path prompt has no accept-filter field, so
//! the configured accept rule is enforced *after* selection — this module
//! owns that rule and the size rule, and the GPUI capability seam owns
//! selecting and reading.
//!
//! `base64_encode` is the credential payload formatter: the authority wants
//! the bare payload, never a data-URL prefix, so the licence-file route
//! encodes through here and the web target strips the prefix through its
//! mirror (`licenceFileContentsBase64`).

/// The file-name extension token, exactly as the web target derives it:
/// `"." + last dot-segment`, lower-cased, and a name without a dot still
/// yields `".<whole-name>"` — the reference's own quirk, kept for parity.
fn extension_token(file_name: &str) -> String {
    let lower = file_name.to_lowercase();
    match lower.rsplit_once('.') {
        Some((_, ext)) => format!(".{ext}"),
        _ => format!(".{lower}"),
    }
}

/// The trimmed tokens of an `accept` list.
pub(crate) fn accept_tokens(accept: &str) -> impl Iterator<Item = &str> {
    accept.split(',').map(str::trim)
}

/// One non-extension `accept` token against a declared media type: `*`,
/// a `type/*` wildcard (the slash is part of the prefix), or an exact type.
pub(crate) fn media_type_accepted(token: &str, media_type: &str) -> bool {
    if token == "*" {
        return true;
    }
    match token.strip_suffix('*') {
        Some(prefix) if prefix.ends_with('/') => media_type.starts_with(prefix),
        _ => token == media_type,
    }
}

/// Whether `accept` admits the given file. Mirrors `fileTypeAccepted`:
/// `.ext` tokens match the extension, `type/*` wildcards and exact MIME types
/// need a MIME read (the GPUI path cannot supply one and fails those rules
/// honestly rather than guessing), and `*` admits everything. `None` is no
/// rule at all; a blank rule names nothing and admits no declared type.
pub fn file_accepts(accept: Option<&str>, file_name: &str, mime_type: Option<&str>) -> bool {
    let Some(accept) = accept else {
        return true;
    };
    let ext = extension_token(file_name);
    accept_tokens(accept).any(|token| {
        if token.is_empty() {
            false
        } else if token.starts_with('.') {
            ext == token.to_lowercase()
        } else {
            token == "*"
                || mime_type
                    .is_some_and(|mime| !mime.is_empty() && media_type_accepted(token, mime))
        }
    })
}

/// The web component's default maximum size (10 MB), applied when the host
/// did not configure one — the same default the Svelte/React targets enforce.
pub const DEFAULT_MAX_FILE_SIZE: u64 = 10 * 1024 * 1024;

/// Mirror of `formatFileSize` (B/KB/MB/GB) with core's exact spelling:
/// one decimal via `toFixed(1)`, then the trailing `.0` stripped by
/// `parseFloat` — so `10 MB`, `2 KB`, `512 B`, not `10.0 MB`.
pub fn format_file_size(bytes: u64) -> String {
    const KIB: u32 = 1024;
    const MIB: u32 = KIB * KIB;
    const GIB: u32 = MIB * KIB;
    let (divisor, unit) = if bytes >= u64::from(GIB) {
        (GIB, "GB")
    } else if bytes >= u64::from(MIB) {
        (MIB, "MB")
    } else if bytes >= u64::from(KIB) {
        (KIB, "KB")
    } else {
        (1, "B")
    };
    // Use the same floating-point representation as the JS formatter.
    let scaled = bytes as f64 / f64::from(divisor);
    // Match JS `parseFloat(scaled.toFixed(1))`: round positive ties upward
    // (half away from zero) rather than Rust's round-half-to-even `{:.1}`,
    // and omit a trailing `.0`.
    let tenths = (scaled * 10.0).round() as u64;
    let whole = tenths / 10;
    let frac = tenths % 10;
    if frac == 0 {
        format!("{whole} {unit}")
    } else {
        format!("{whole}.{frac} {unit}")
    }
}

/// The first built-in upload validation rule a file failed.
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum FileUploadError {
    TooLarge { max_size: u64 },
    TypeNotAccepted { accept: String },
}

impl std::fmt::Display for FileUploadError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::TooLarge { max_size } => write!(
                formatter,
                "File too large. Maximum size is {}",
                format_file_size(*max_size)
            ),
            Self::TypeNotAccepted { accept } => {
                write!(
                    formatter,
                    "File type not accepted. Accepted types: {accept}"
                )
            }
        }
    }
}

impl std::error::Error for FileUploadError {}

/// Apply the built-in upload rules in the same order as `validateUploadFile`.
///
/// # Errors
///
/// Returns an error when the size exceeds the limit or the accept rule rejects the file.
pub fn validate_upload_file(
    file_name: &str,
    mime_type: Option<&str>,
    size: u64,
    max_size: Option<u64>,
    accept: Option<&str>,
) -> Result<(), FileUploadError> {
    let max_size = max_size.unwrap_or(DEFAULT_MAX_FILE_SIZE);
    if size > max_size {
        return Err(FileUploadError::TooLarge { max_size });
    }
    if let Some(rule) = accept.filter(|rule| !file_accepts(Some(rule), file_name, mime_type)) {
        return Err(FileUploadError::TypeNotAccepted {
            accept: rule.to_owned(),
        });
    }
    Ok(())
}

/// Standard base64 encoding of raw bytes — the licence-file credential
/// payload. Dependency-free on purpose (the shared Rust target has no runtime
/// base64 and a new crate dependency is not this card's to add).
pub fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0];
        let b1 = chunk.get(1).copied().unwrap_or(0);
        let b2 = chunk.get(2).copied().unwrap_or(0);
        out.push(char::from(TABLE[usize::from(b0 >> 2)]));
        out.push(char::from(TABLE[usize::from(((b0 & 3) << 4) | (b1 >> 4))]));
        out.push(if chunk.len() > 1 {
            char::from(TABLE[usize::from(((b1 & 15) << 2) | (b2 >> 6))])
        } else {
            '='
        });
        out.push(if chunk.len() > 2 {
            char::from(TABLE[usize::from(b2 & 63)])
        } else {
            '='
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extension_tokens_match_case_insensitively() {
        assert!(file_accepts(Some(".lic"), "machine.lic", None));
        assert!(file_accepts(Some(".LIC"), "MACHINE.LIC", None));
        assert!(file_accepts(Some(".pdf,.lic"), "machine.lic", None));
        assert!(!file_accepts(Some(".lic"), "machine.txt", None));
        assert!(!file_accepts(Some(".pdf"), "machine.lic", None));
    }

    #[test]
    fn empty_mime_and_tokens_do_not_bypass_accept_rules() {
        for accept in ["", " ", ".lic,", ",.lic"] {
            assert_eq!(
                validate_upload_file("machine.txt", Some(""), 1, Some(10), Some(accept)),
                Err(FileUploadError::TypeNotAccepted {
                    accept: accept.to_owned()
                })
            );
        }
        assert!(file_accepts(Some(".lic,"), "machine.lic", Some("")));
        assert!(file_accepts(Some("*,"), "machine.txt", Some("")));
        assert!(file_accepts(Some(".É"), "machine.é", None));
    }

    #[test]
    fn mime_rules_need_a_mime_read_and_never_guess() {
        assert!(file_accepts(
            Some("image/*"),
            "photo.png",
            Some("image/png")
        ));
        assert!(file_accepts(
            Some("image/png"),
            "photo.png",
            Some("image/png")
        ));
        assert!(!file_accepts(Some("image/*"), "photo.png", None));
        assert!(!file_accepts(Some("image/png"), "photo.png", None));
        assert!(!file_accepts(
            Some("image/*"),
            "photo.png",
            Some("text/plain")
        ));
    }

    #[test]
    fn wildcard_and_absent_accept_admit_everything() {
        assert!(file_accepts(Some("*"), "anything.bin", None));
        assert!(file_accepts(Some(" .lic, * "), "anything.bin", None));
        assert!(file_accepts(None, "anything.bin", None));
    }

    #[test]
    fn blank_accept_admits_no_declared_type() {
        assert!(!file_accepts(Some(""), "a.wav", Some("audio/wav")));
        assert!(!file_accepts(Some("  "), "anything.bin", None));
    }

    #[test]
    fn type_wildcards_keep_the_slash() {
        assert!(file_accepts(Some("text/*"), "a.txt", Some("text/plain")));
        assert!(!file_accepts(Some("text/*"), "a.txt", Some("textual/x")));
    }

    #[test]
    fn extension_token_keeps_the_reference_quirk_for_dotless_names() {
        // Core derives ".noext" for a name without a dot; `.noext` matches.
        assert!(file_accepts(Some(".noext"), "noext", None));
        assert!(!file_accepts(Some(".txt"), "noext", None));
    }

    #[test]
    fn trailing_dot_matches_the_empty_extension_like_web() {
        assert!(file_accepts(Some("."), "name.", None));
        assert!(!file_accepts(Some(".name"), "name.", None));
    }

    #[test]
    fn size_rule_precedes_accept() {
        assert_eq!(
            validate_upload_file("big.txt", None, 5 * 1024 * 1024, Some(1024), Some(".lic")),
            Err(FileUploadError::TooLarge { max_size: 1024 })
        );
        assert_eq!(
            validate_upload_file("ok.lic", None, 512, Some(1024), Some(".lic")),
            Ok(())
        );
        assert_eq!(
            validate_upload_file("ok.txt", None, 512, Some(1024), Some(".lic")),
            Err(FileUploadError::TypeNotAccepted {
                accept: ".lic".into()
            })
        );
    }

    #[test]
    fn default_max_size_is_ten_megabytes() {
        assert_eq!(DEFAULT_MAX_FILE_SIZE, 10 * 1024 * 1024);
        assert_eq!(
            validate_upload_file("big.bin", None, DEFAULT_MAX_FILE_SIZE + 1, None, None),
            Err(FileUploadError::TooLarge {
                max_size: DEFAULT_MAX_FILE_SIZE
            })
        );
    }

    /// Cross-implementation vectors: the exact error copy must match the
    /// web target's `validateUploadFile` / `formatFileSize` output (core
    /// `toFixed(1)` + `parseFloat`), so a rejection means the same string on
    /// every runtime.
    #[test]
    fn error_copy_vectors_match_the_web_exactly() {
        assert_eq!(format_file_size(0), "0 B");
        assert_eq!(format_file_size(512), "512 B");
        assert_eq!(format_file_size(1023), "1023 B");
        assert_eq!(format_file_size(1024), "1 KB");
        assert_eq!(format_file_size(1280), "1.3 KB");
        assert_eq!(format_file_size(1536), "1.5 KB");
        assert_eq!(format_file_size(1792), "1.8 KB");
        assert_eq!(format_file_size(2048), "2 KB");
        assert_eq!(format_file_size(5 * 1024 * 1024), "5 MB");
        assert_eq!(format_file_size(10 * 1024 * 1024), "10 MB");
        assert_eq!(format_file_size(10 * 1024 * 1024 + 1), "10 MB");
        assert_eq!(format_file_size(1024 * 1024 * 1024), "1 GB");
        assert_eq!(format_file_size(1024_u64.pow(4)), "1024 GB");
        assert_eq!(
            validate_upload_file("a.bin", None, 2 * 1024 * 1024, Some(1024 * 1024), None)
                .expect_err("file exceeds the limit")
                .to_string(),
            "File too large. Maximum size is 1 MB"
        );
        assert_eq!(
            validate_upload_file("a.txt", None, 1, Some(1024), Some("image/*"))
                .expect_err("file has no accepted MIME type")
                .to_string(),
            "File type not accepted. Accepted types: image/*"
        );
    }

    #[test]
    fn base64_matches_rfc4648_vectors() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"foobar"), "Zm9vYmFy");
        // Binary payloads keep every byte.
        assert_eq!(base64_encode(&[0x00, 0xff, 0x10, 0x80]), "AP8QgA==");
    }

    #[test]
    fn base64_never_carries_a_data_url_prefix() {
        let encoded = base64_encode(b"licence payload");
        assert!(!encoded.starts_with("data:"));
        assert!(!encoded.contains(','));
    }
}
