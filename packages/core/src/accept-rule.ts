/**
 * The `accept` vocabulary shared by file uploads and inbound external files.
 * Internal: not part of the package's public surface.
 * Rust mirror: packages/contracts/headless/src/file_upload.rs.
 */

/** The trimmed tokens of an `accept` list. */
export function acceptTokens(accept: string): Array<string> {
  return accept.split(",").map((token) => token.trim());
}

/**
 * One non-extension `accept` token against a declared media type: `*`, a
 * `type/*` wildcard (the slash is part of the prefix), or an exact type.
 */
export function mediaTypeAccepted(token: string, mediaType: string): boolean {
  if (token === "*") {
    return true;
  }
  return token.endsWith("/*") ? mediaType.startsWith(token.slice(0, -1)) : mediaType === token;
}
