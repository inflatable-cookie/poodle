export type ParsedEmbed = {
  provider: string;
  id: string;
  originalUrl?: string;
  originalEmbed?: string;
  width?: number;
  height?: number;
  embedType?: "video" | "audio" | "playlist" | "generic";
};

export type EmbedParseResult = {
  success: boolean;
  parsed: ParsedEmbed | null;
  error?: string;
};

export type EmbedMeta = {
  title?: string;
  description?: string;
  duration?: number;
  thumbnailUrl?: string;
  authorName?: string;
};

export type EmbedParseState = {
  parsed: ParsedEmbed | null;
  error: string | null;
};

type ParsedHttpUrl = {
  url: URL;
  normalizedUrl: string;
};

type KnownProviderMatch = {
  provider: "youtube" | "vimeo" | "audioboom";
  id: string;
  embedType?: "video" | "audio";
};

type ParsedIframeMarkup = {
  attributes: Map<string, string>;
  ambiguous: boolean;
};

const MAX_TIME_SECONDS = 4_294_967_295;
const YOUTUBE_SHORT_HOSTS = new Set(["youtu.be", "www.youtu.be"]);
const YOUTUBE_MAIN_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
]);
const YOUTUBE_NOCOOKIE_HOSTS = new Set(["youtube-nocookie.com", "www.youtube-nocookie.com"]);
const VIMEO_MAIN_HOSTS = new Set(["vimeo.com", "www.vimeo.com", "m.vimeo.com"]);
const VIMEO_PLAYER_HOSTS = new Set(["player.vimeo.com"]);
const AUDIOBOOM_HOSTS = new Set(["audioboom.com", "www.audioboom.com", "embeds.audioboom.com"]);

const KNOWN_PROVIDERS = new Set(["youtube", "vimeo", "audioboom"]);

export function isKnownEmbedProvider(provider: string): boolean {
  return KNOWN_PROVIDERS.has(provider);
}

export function normalizeSafeEmbedUrl(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const parsed = parseHttpUrl(value, false);
  return parsed?.normalizedUrl;
}

export function detectParsedEmbed(input: string): ParsedEmbed | null {
  const trimmed = input.trim();

  if (!trimmed) {
    return null;
  }

  if (trimmed.startsWith("<") && trimmed.toLowerCase().includes("iframe")) {
    const iframe = parseIframeMarkup(trimmed);
    const width = parseOptionalDimension(iframe.attributes.get("width") ?? null);
    const height = parseOptionalDimension(iframe.attributes.get("height") ?? null);

    if (iframe.attributes.has("src")) {
      const rawSrc = iframe.attributes.get("src") ?? "";
      const parsedSrc = parseHttpUrl(rawSrc, false);
      if (!parsedSrc) {
        return null;
      }

      const matched = iframe.ambiguous ? null : matchKnownProvider(parsedSrc.url);
      if (matched) {
        const result: ParsedEmbed = {
          provider: matched.provider,
          id: matched.id,
          originalUrl: parsedSrc.normalizedUrl,
          originalEmbed: trimmed,
          width,
          height,
        };
        if (matched.embedType) {
          result.embedType = matched.embedType;
        }
        return result;
      }

      return {
        provider: "generic",
        id: parsedSrc.normalizedUrl,
        originalUrl: parsedSrc.normalizedUrl,
        originalEmbed: trimmed,
        width,
        height,
        embedType: "generic",
      };
    }

    return {
      provider: "generic",
      id: trimmed,
      originalUrl: undefined,
      originalEmbed: trimmed,
      width,
      height,
      embedType: "generic",
    };
  }

  const explicitUrl = parseHttpUrl(trimmed, false);
  if (explicitUrl) {
    const matched = matchKnownProvider(explicitUrl.url);
    if (matched) {
      const result: ParsedEmbed = {
        provider: matched.provider,
        id: matched.id,
        originalUrl: explicitUrl.normalizedUrl,
      };
      if (matched.embedType) {
        result.embedType = matched.embedType;
      }
      return result;
    }

    return {
      provider: "generic",
      id: explicitUrl.normalizedUrl,
      originalUrl: explicitUrl.normalizedUrl,
      embedType: "generic",
    };
  }

  const schemelessUrl = parseHttpUrl(trimmed, true);
  if (schemelessUrl) {
    const matched = matchKnownProvider(schemelessUrl.url);
    if (matched) {
      const result: ParsedEmbed = {
        provider: matched.provider,
        id: matched.id,
        originalUrl: schemelessUrl.normalizedUrl,
      };
      if (matched.embedType) {
        result.embedType = matched.embedType;
      }
      return result;
    }
  }

  return null;
}

export function resolveEmbedParseState(value: string, providers: Array<string>): EmbedParseState {
  const result = parseEmbed(value, {
    allowedProviders: providers,
    allowGeneric: true,
  });
  return {
    parsed: result.parsed,
    error: result.success ? null : (result.error ?? null),
  };
}

export function parseEmbed(
  input: string,
  options: {
    allowedProviders?: Array<string>;
    allowGeneric?: boolean;
  } = {},
): EmbedParseResult {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      success: true,
      parsed: null,
    };
  }

  const parsed = detectParsedEmbed(trimmed);
  if (!parsed) {
    return {
      success: false,
      parsed: null,
      error: "Could not parse embed source",
    };
  }

  if (parsed.provider === "generic" && options.allowGeneric === false) {
    return {
      success: false,
      parsed: null,
      error: "Generic embeds are not allowed",
    };
  }

  if (
    options.allowedProviders &&
    options.allowedProviders.length > 0 &&
    !options.allowedProviders.includes(parsed.provider)
  ) {
    return {
      success: false,
      parsed: null,
      error: `Provider "${parsed.provider}" is not allowed`,
    };
  }

  return {
    success: true,
    parsed,
  };
}

export function getEmbedPreviewUrl(
  embed: Pick<ParsedEmbed, "provider" | "id" | "originalUrl">,
): string | null {
  if (isKnownEmbedProvider(embed.provider)) {
    return buildKnownProviderEmbedUrl(embed, true);
  }
  return normalizeSafeEmbedUrl(embed.originalUrl) ?? null;
}

export function renderEmbed(
  embed: Pick<
    ParsedEmbed,
    "provider" | "id" | "originalUrl" | "originalEmbed" | "width" | "height"
  >,
): string | null {
  if (isKnownEmbedProvider(embed.provider)) {
    const src = buildKnownProviderEmbedUrl(embed, false);
    if (!src) {
      return null;
    }

    const dimensions = formatIframeDimensions(embed.width, embed.height);
    if (embed.provider === "audioboom") {
      return `<iframe src="${src}"${dimensions} loading="lazy"></iframe>`;
    }
    return `<iframe src="${src}"${dimensions} loading="lazy" allowfullscreen></iframe>`;
  }

  if (embed.originalEmbed) {
    return embed.originalEmbed;
  }

  return null;
}

export function getThumbnailUrl(
  embed: Pick<ParsedEmbed, "provider" | "id">,
  quality: "default" | "medium" | "high" | "max" = "high",
): string | null {
  if (embed.provider !== "youtube") {
    return null;
  }

  const file =
    quality === "max"
      ? "maxresdefault.jpg"
      : quality === "medium"
        ? "mqdefault.jpg"
        : quality === "default"
          ? "default.jpg"
          : "hqdefault.jpg";

  return `https://img.youtube.com/vi/${embed.id}/${file}`;
}

export function getProviderAccent(provider: string): string {
  switch (provider) {
    case "youtube":
      return "#ff0033";
    case "vimeo":
      return "#1ab7ea";
    case "audioboom":
      return "#f97316";
    default:
      return "#64748b";
  }
}

export async function lookupMeta(
  embed: Pick<ParsedEmbed, "provider" | "id" | "originalUrl">,
): Promise<EmbedMeta | null> {
  const url = getOEmbedUrl(embed);
  if (!url) {
    return null;
  }

  try {
    const response = await fetch(url);
    if (!response.ok) {
      return null;
    }

    const data: unknown = await response.json();
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return null;
    }
    const fields = Object.fromEntries(Object.entries(data));

    return {
      title: typeof fields.title === "string" ? fields.title : undefined,
      description: typeof fields.description === "string" ? fields.description : undefined,
      duration:
        typeof fields.duration === "number" && Number.isFinite(fields.duration)
          ? fields.duration
          : undefined,
      thumbnailUrl: typeof fields.thumbnail_url === "string" ? fields.thumbnail_url : undefined,
      authorName: typeof fields.author_name === "string" ? fields.author_name : undefined,
    };
  } catch {
    return null;
  }
}

function getOEmbedUrl(embed: Pick<ParsedEmbed, "provider" | "id" | "originalUrl">): string | null {
  const verifiedOriginalUrl =
    embed.originalUrl && parseVerifiedProviderUrl(embed.originalUrl, embed.provider)
      ? embed.originalUrl
      : null;
  const originalUrl = verifiedOriginalUrl ?? renderOriginalUrl(embed);
  if (!originalUrl) {
    return null;
  }

  switch (embed.provider) {
    case "youtube":
      return `https://www.youtube.com/oembed?url=${encodeURIComponent(originalUrl)}&format=json`;
    case "vimeo":
      return `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(originalUrl)}`;
    case "audioboom":
      return `https://api.audioboom.com/oembed?url=${encodeURIComponent(originalUrl)}&format=json`;
    default:
      return null;
  }
}

function renderOriginalUrl(embed: Pick<ParsedEmbed, "provider" | "id">): string | null {
  switch (embed.provider) {
    case "youtube":
      return `https://www.youtube.com/watch?v=${embed.id}`;
    case "vimeo":
      return `https://vimeo.com/${embed.id}`;
    case "audioboom":
      return `https://audioboom.com/posts/${embed.id}`;
    default:
      return null;
  }
}

function buildKnownProviderEmbedUrl(
  embed: Pick<ParsedEmbed, "provider" | "id" | "originalUrl">,
  privacyEnhanced: boolean,
): string | null {
  switch (embed.provider) {
    case "youtube": {
      if (!isYoutubeId(embed.id)) {
        return null;
      }
      const host = privacyEnhanced ? "www.youtube-nocookie.com" : "www.youtube.com";
      const base = `https://${host}/embed/${embed.id}`;
      const verifiedUrl = embed.originalUrl
        ? parseVerifiedProviderUrl(embed.originalUrl, "youtube")
        : null;
      const startSeconds = verifiedUrl ? extractYoutubeStartSeconds(verifiedUrl) : null;
      return startSeconds !== null ? `${base}?start=${startSeconds}` : base;
    }
    case "vimeo": {
      if (!isDigits(embed.id)) {
        return null;
      }
      const base = `https://player.vimeo.com/video/${embed.id}`;
      const verifiedUrl = embed.originalUrl
        ? parseVerifiedProviderUrl(embed.originalUrl, "vimeo")
        : null;
      const hash = verifiedUrl ? extractVimeoHash(verifiedUrl) : null;
      const startTime = verifiedUrl ? extractVimeoStartTime(verifiedUrl) : null;
      const withHash = hash ? `${base}?h=${hash}` : base;
      return startTime ? `${withHash}#t=${startTime}` : withHash;
    }
    case "audioboom": {
      if (!isDigits(embed.id)) {
        return null;
      }
      return `https://embeds.audioboom.com/posts/${embed.id}/embed/v5`;
    }
    default:
      return null;
  }
}

function formatIframeDimensions(width?: number, height?: number): string {
  let out = "";
  if (typeof width === "number" && Number.isInteger(width) && width > 0) {
    out += ` width="${width}"`;
  }
  if (typeof height === "number" && Number.isInteger(height) && height > 0) {
    out += ` height="${height}"`;
  }
  return out;
}

function parseHttpUrl(input: string, allowSchemeless: boolean): ParsedHttpUrl | null {
  const trimmed = input.trim();
  if (!trimmed || hasWhitespaceOrControl(trimmed)) {
    return null;
  }

  let candidate: string;
  if (trimmed[0] === "/" && trimmed[1] === "/") {
    if (trimmed[2] === "/" || trimmed[2] === "\\") {
      return null;
    }
    candidate = `https:${trimmed}`;
  } else if (/^[A-Za-z][A-Za-z0-9+.-]*:/.test(trimmed)) {
    const lower = trimmed.toLowerCase();
    if (!(lower.startsWith("http://") || lower.startsWith("https://"))) {
      return null;
    }
    candidate = trimmed;
  } else if (allowSchemeless) {
    const first = trimmed[0];
    if (first === "/" || first === "\\" || first === "." || first === "?" || first === "#") {
      return null;
    }
    candidate = `https://${trimmed}`;
  } else {
    return null;
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  if ((url.protocol !== "http:" && url.protocol !== "https:") || !url.hostname) {
    return null;
  }

  return {
    url,
    normalizedUrl: candidate,
  };
}

function parseVerifiedProviderUrl(input: string, provider: string): URL | null {
  const parsed = parseHttpUrl(input, false);
  if (!parsed) {
    return null;
  }
  if (!isProviderHost(parsed.url, provider)) {
    return null;
  }
  return parsed.url;
}

function isProviderHost(url: URL, provider: string): boolean {
  if (url.port !== "" || url.username !== "" || url.password !== "") {
    return false;
  }
  const host = url.hostname.toLowerCase();
  switch (provider) {
    case "youtube":
      return (
        YOUTUBE_SHORT_HOSTS.has(host) ||
        YOUTUBE_MAIN_HOSTS.has(host) ||
        YOUTUBE_NOCOOKIE_HOSTS.has(host)
      );
    case "vimeo":
      return VIMEO_MAIN_HOSTS.has(host) || VIMEO_PLAYER_HOSTS.has(host);
    case "audioboom":
      return AUDIOBOOM_HOSTS.has(host);
    default:
      return false;
  }
}

function matchKnownProvider(url: URL): KnownProviderMatch | null {
  if (url.port !== "" || url.username !== "" || url.password !== "") {
    return null;
  }

  const host = url.hostname.toLowerCase();
  const segments = pathSegments(url.pathname);
  const [first, second, third] = segments;

  if (YOUTUBE_SHORT_HOSTS.has(host)) {
    if (segments.length === 1 && first && isYoutubeId(first)) {
      return { provider: "youtube", id: first };
    }
    return null;
  }

  if (YOUTUBE_MAIN_HOSTS.has(host)) {
    if (segments.length === 1 && first === "watch") {
      const videoId = url.searchParams.get("v");
      if (videoId && isYoutubeId(videoId)) {
        return { provider: "youtube", id: videoId };
      }
      return null;
    }
    if (segments.length === 2 && first === "embed" && second && isYoutubeId(second)) {
      return { provider: "youtube", id: second };
    }
    return null;
  }

  if (YOUTUBE_NOCOOKIE_HOSTS.has(host)) {
    if (segments.length === 2 && first === "embed" && second && isYoutubeId(second)) {
      return { provider: "youtube", id: second };
    }
    return null;
  }

  if (VIMEO_MAIN_HOSTS.has(host)) {
    if (segments.length === 1 && first && isDigits(first)) {
      return { provider: "vimeo", id: first, embedType: "video" };
    }
    if (segments.length === 2 && first && second && isDigits(first) && isVimeoHash(second)) {
      return { provider: "vimeo", id: first, embedType: "video" };
    }
    return null;
  }

  if (VIMEO_PLAYER_HOSTS.has(host)) {
    if (segments.length === 2 && first === "video" && second && isDigits(second)) {
      return { provider: "vimeo", id: second, embedType: "video" };
    }
    return null;
  }

  if (AUDIOBOOM_HOSTS.has(host)) {
    if (segments.length >= 2 && first === "posts" && second) {
      const postId = extractAudioboomPostId(second);
      if (postId && (segments.length === 2 || third === "embed")) {
        return { provider: "audioboom", id: postId, embedType: "audio" };
      }
    }
    return null;
  }

  return null;
}

function extractYoutubeStartSeconds(url: URL): number | null {
  const startParam = url.searchParams.get("start");
  if (startParam !== null) {
    const seconds = parseUnsignedIntegerSeconds(startParam);
    if (seconds !== null) {
      return seconds;
    }
  }

  const timeParam = url.searchParams.get("t");
  if (timeParam !== null) {
    return parseDurationSeconds(timeParam);
  }

  return null;
}

function extractVimeoHash(url: URL): string | null {
  const queryHash = url.searchParams.get("h");
  if (queryHash !== null) {
    return isVimeoHash(queryHash) ? queryHash : null;
  }

  const host = url.hostname.toLowerCase();
  if (VIMEO_MAIN_HOSTS.has(host)) {
    const segments = pathSegments(url.pathname);
    const [first, second] = segments;
    if (segments.length === 2 && first && second && isDigits(first) && isVimeoHash(second)) {
      return second;
    }
  }

  return null;
}

function extractVimeoStartTime(url: URL): string | null {
  if (!url.hash.startsWith("#")) {
    return null;
  }
  const fragment = url.hash.slice(1);
  if (!(fragment.startsWith("t=") || fragment.startsWith("T="))) {
    return null;
  }
  const raw = fragment.slice(2);
  if (parseDurationSeconds(raw) === null) {
    return null;
  }
  return raw.toLowerCase();
}

function parseUnsignedIntegerSeconds(value: string): number | null {
  if (!/^[0-9]+$/.test(value)) {
    return null;
  }
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_TIME_SECONDS) {
    return null;
  }
  return parsed;
}

function parseDurationSeconds(value: string): number | null {
  if (!value) {
    return null;
  }
  if (/^[0-9]+$/.test(value)) {
    return parseUnsignedIntegerSeconds(value);
  }
  const match = /^(?:([0-9]+)h)?(?:([0-9]+)m)?(?:([0-9]+)s)?$/i.exec(value);
  if (!match || (!match[1] && !match[2] && !match[3])) {
    return null;
  }
  const hours = match[1] ? Number(match[1]) : 0;
  const minutes = match[2] ? Number(match[2]) : 0;
  const seconds = match[3] ? Number(match[3]) : 0;
  const total = hours * 3600 + minutes * 60 + seconds;
  if (!Number.isSafeInteger(total) || total < 0 || total > MAX_TIME_SECONDS) {
    return null;
  }
  return total;
}

function parseIframeMarkup(input: string): ParsedIframeMarkup {
  const attributes = new Map<string, string>();
  if (input.length < 7 || input.slice(0, 7).toLowerCase() !== "<iframe") {
    return { attributes, ambiguous: true };
  }

  const boundary = input[7];
  if (
    boundary !== undefined &&
    !isAsciiWhitespace(boundary) &&
    boundary !== ">" &&
    boundary !== "/"
  ) {
    return { attributes, ambiguous: true };
  }

  let index = 7;
  let ambiguous = false;
  let selfClosing = false;
  let closedOpeningTag = false;

  while (index < input.length) {
    while (index < input.length && isAsciiWhitespace(input[index])) {
      index += 1;
    }

    if (index >= input.length) {
      ambiguous = true;
      break;
    }

    const ch = input[index];
    if (ch === ">") {
      index += 1;
      closedOpeningTag = true;
      break;
    }

    if (ch === "/") {
      if (input[index + 1] === ">") {
        index += 2;
        selfClosing = true;
        closedOpeningTag = true;
        break;
      }
      index += 1;
      continue;
    }

    const nameStart = index;
    while (
      index < input.length &&
      !isAsciiWhitespace(input[index]) &&
      input[index] !== "=" &&
      input[index] !== ">" &&
      input[index] !== "/"
    ) {
      const c = input[index];
      if (c === '"' || c === "'" || c === "<") {
        ambiguous = true;
      }
      index += 1;
    }

    const name = input.slice(nameStart, index).toLowerCase();
    if (!name || ambiguous) {
      ambiguous = true;
      break;
    }

    while (index < input.length && isAsciiWhitespace(input[index])) {
      index += 1;
    }

    let value = "";
    if (index < input.length && input[index] === "=") {
      index += 1;
      while (index < input.length && isAsciiWhitespace(input[index])) {
        index += 1;
      }

      if (index >= input.length) {
        ambiguous = true;
        break;
      }

      const quote = input[index];
      if (quote === '"' || quote === "'") {
        index += 1;
        const valueStart = index;
        const valueEnd = input.indexOf(quote, valueStart);
        if (valueEnd === -1) {
          ambiguous = true;
          break;
        }
        value = decodeBasicHtmlEntities(input.slice(valueStart, valueEnd));
        index = valueEnd + 1;
      } else {
        const valueStart = index;
        while (index < input.length && !isAsciiWhitespace(input[index]) && input[index] !== ">") {
          const c = input[index];
          if (c === '"' || c === "'" || c === "<" || c === "=" || c === "`") {
            ambiguous = true;
          }
          index += 1;
        }
        if (index === valueStart || ambiguous) {
          ambiguous = true;
          break;
        }
        value = decodeBasicHtmlEntities(input.slice(valueStart, index));
      }
    }

    if (!attributes.has(name)) {
      attributes.set(name, value);
    }
  }

  if (!closedOpeningTag) {
    ambiguous = true;
  }

  if (!ambiguous) {
    const remainder = input.slice(index);
    if (selfClosing) {
      if (remainder.trim().length > 0) {
        ambiguous = true;
      }
    } else if (!isCleanIframeTail(remainder)) {
      ambiguous = true;
    }
  }

  if (attributes.has("srcdoc")) {
    ambiguous = true;
  }

  return { attributes, ambiguous };
}

function isCleanIframeTail(remainder: string): boolean {
  const lower = remainder.toLowerCase();
  const closeIdx = lower.indexOf("</iframe");
  if (closeIdx === -1) {
    return false;
  }
  const beforeClose = remainder.slice(0, closeIdx);
  if (beforeClose.includes("<")) {
    return false;
  }
  let index = closeIdx + "</iframe".length;
  while (index < remainder.length && isAsciiWhitespace(remainder[index])) {
    index += 1;
  }
  if (remainder[index] !== ">") {
    return false;
  }
  return remainder.slice(index + 1).trim().length === 0;
}

function decodeBasicHtmlEntities(value: string): string {
  return value.replaceAll(/&(amp|quot|lt|gt|#39|#x27);/gi, (entity) => {
    switch (entity.toLowerCase()) {
      case "&amp;":
        return "&";
      case "&quot;":
        return '"';
      case "&lt;":
        return "<";
      case "&gt;":
        return ">";
      case "&#39;":
      case "&#x27;":
        return "'";
      default:
        return entity;
    }
  });
}

function pathSegments(pathname: string): Array<string> {
  if (!pathname || pathname === "/") {
    return [];
  }
  const withoutLeading = pathname.startsWith("/") ? pathname.slice(1) : pathname;
  const normalized = withoutLeading.endsWith("/") ? withoutLeading.slice(0, -1) : withoutLeading;
  if (!normalized) {
    return [];
  }
  return normalized.split("/");
}

function extractAudioboomPostId(segment: string): string | null {
  const match = /^([0-9]+)(?:-.*)?$/.exec(segment);
  return match?.[1] ?? null;
}

function parseOptionalDimension(value: string | null): number | undefined {
  if (!value) {
    return undefined;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function hasWhitespaceOrControl(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isAsciiWhitespace(char: string | undefined): boolean {
  return char === " " || char === "\t" || char === "\n" || char === "\r" || char === "\f";
}

function isYoutubeId(value: string): boolean {
  return /^[A-Za-z0-9_-]+$/.test(value);
}

function isDigits(value: string): boolean {
  return /^[0-9]+$/.test(value);
}

function isVimeoHash(value: string): boolean {
  return /^[0-9a-fA-F]{1,64}$/.test(value);
}
