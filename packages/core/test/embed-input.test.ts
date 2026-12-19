import { describe, expect, test } from "bun:test";
import {
  detectParsedEmbed,
  getEmbedPreviewUrl,
  parseEmbed,
  renderEmbed,
} from "../src/embed-input";

describe("embed allow-list and host matching", () => {
  test("rejects every reproduced allow-list bypass when only youtube is allowed", () => {
    const bypasses = [
      '<iframe src="https://example.invalid/x?u=youtube.com/embed/abc"></iframe>',
      '<iframe data-src="https://www.youtube.com/embed/abc" src="https://example.invalid/x"></iframe>',
      '<iframe src="https://www.youtube.com/embed/abc"></iframe><script>alert(1)</script>',
      '<iframe src="https://www.youtube.com/embed/abc" srcdoc="<p>injected</p>"></iframe>',
      "https://notyoutube.com/embed/abc",
      "https://youtube.com.example.invalid/watch?v=abc",
      "https://youtube.com@example.invalid/watch?v=abc",
    ];

    for (const input of bypasses) {
      const result = parseEmbed(input, { allowedProviders: ["youtube"] });
      expect(result.success, input).toBe(false);
      expect(result.parsed, input).toBeNull();
      expect(result.error, input).toBe('Provider "generic" is not allowed');
    }
  });

  test("rejects non-http and non-https sources as parse failures", () => {
    const invalidSources = [
      '<iframe src="javascript:alert(1)"></iframe>',
      '<iframe src="JAVASCRIPT:alert(1)"></iframe>',
      '<iframe src="data:text/html,<script>alert(1)</script>"></iframe>',
      '<iframe src="vbscript:msgbox(1)"></iframe>',
      '<iframe src="ftp://example.invalid/video.mp4"></iframe>',
      '<iframe src=javascript:alert("1")></iframe>',
      "<iframe src=javascript:alert('1')></iframe>",
      "<iframe src=javascript:a=1></iframe>",
      "<iframe src=javascript:`1`></iframe>",
      "<iframe src=data:text/html,<script>alert(1)</script>></iframe>",
      "<iframe src=data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==></iframe>",
      "<iframe data-x=a=1 src=javascript:alert(1)></iframe>",
      "javascript:alert(1)",
      "data:text/html,<h1>hi</h1>",
      "ftp://example.invalid/video.mp4",
      "file:///etc/passwd",
    ];

    for (const input of invalidSources) {
      expect(detectParsedEmbed(input), input).toBeNull();
      const result = parseEmbed(input);
      expect(result.success, input).toBe(false);
      expect(result.parsed, input).toBeNull();
      expect(result.error, input).toBe("Could not parse embed source");
    }
  });

  test("reads iframe attributes by whole name, case-insensitively, first duplicate wins, unquoted supported", () => {
    const unquoted = detectParsedEmbed(
      "<IFRAME SRC=https://www.youtube.com/embed/dQw4w9WgXcQ WIDTH=640 HEIGHT=360></IFRAME>",
    );
    expect(unquoted).toMatchObject({
      provider: "youtube",
      id: "dQw4w9WgXcQ",
      originalUrl: "https://www.youtube.com/embed/dQw4w9WgXcQ",
      width: 640,
      height: 360,
    });

    const firstDuplicateBad = parseEmbed(
      '<iframe src="https://example.invalid/x" src="https://www.youtube.com/embed/abc"></iframe>',
      { allowedProviders: ["youtube"] },
    );
    expect(firstDuplicateBad.success).toBe(false);

    const firstDuplicateGood = parseEmbed(
      '<iframe src="https://www.youtube.com/embed/abc" src="https://example.invalid/x"></iframe>',
      { allowedProviders: ["youtube"] },
    );
    expect(firstDuplicateGood.success).toBe(true);
    expect(firstDuplicateGood.parsed?.provider).toBe("youtube");
    expect(renderEmbed(firstDuplicateGood.parsed!)).toBe(
      '<iframe src="https://www.youtube.com/embed/abc" loading="lazy" allowfullscreen></iframe>',
    );
  });

  test("accepts scheme-less, protocol-relative, youtu.be, nocookie, and reordered watch query URLs", () => {
    const cases: Array<[string, string, string]> = [
      ["youtu.be/dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
      ["www.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
      ["https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=42s", "youtube", "dQw4w9WgXcQ"],
      ["https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
      ["https://youtube-nocookie.com/embed/dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ"],
      [
        '<iframe src="//www.youtube.com/embed/dQw4w9WgXcQ" width="560" height="315"></iframe>',
        "youtube",
        "dQw4w9WgXcQ",
      ],
      ["vimeo.com/76979871", "vimeo", "76979871"],
      ["https://www.vimeo.com/76979871/a1b2c3d4e5", "vimeo", "76979871"],
      ['<iframe src="//player.vimeo.com/video/76979871?h=a1b2c3d4e5"></iframe>', "vimeo", "76979871"],
      ["audioboom.com/posts/8571234", "audioboom", "8571234"],
      ["https://www.audioboom.com/posts/8571234-episode-one", "audioboom", "8571234"],
      ['<iframe src="//embeds.audioboom.com/posts/8571234/embed/v5"></iframe>', "audioboom", "8571234"],
    ];

    for (const [input, provider, id] of cases) {
      const parsed = detectParsedEmbed(input);
      expect(parsed, input).not.toBeNull();
      expect(parsed?.provider, input).toBe(provider);
      expect(parsed?.id, input).toBe(id);
      expect(parsed?.originalUrl?.startsWith("https://") || parsed?.originalUrl?.startsWith("http://"), input).toBe(
        true,
      );
    }
  });

  test("renderEmbed never emits originalEmbed for known providers, but keeps it for generic", () => {
    const youtube = detectParsedEmbed(
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" onclick="alert(1)" width="560" height="315"></iframe>',
    );
    expect(youtube?.provider).toBe("youtube");
    expect(youtube?.originalEmbed).toContain('onclick="alert(1)"');
    expect(renderEmbed(youtube!)).toBe(
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" width="560" height="315" loading="lazy" allowfullscreen></iframe>',
    );

    const genericHtml = '<iframe src="https://example.invalid/embed/1"></iframe>';
    const generic = detectParsedEmbed(genericHtml);
    expect(generic?.provider).toBe("generic");
    expect(renderEmbed(generic!)).toBe(genericHtml);
  });

  test("preserves validated Vimeo h hash and YouTube/Vimeo start time without copying other params", () => {
    const ytStart = detectParsedEmbed(
      "https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=1m30s&autoplay=1",
    );
    expect(renderEmbed(ytStart!)).toBe(
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?start=90" loading="lazy" allowfullscreen></iframe>',
    );
    expect(getEmbedPreviewUrl(ytStart!)).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=90",
    );

    const ytEmbedStart = detectParsedEmbed(
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?start=45&amp;rel=0"></iframe>',
    );
    expect(renderEmbed(ytEmbedStart!)).toBe(
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?start=45" loading="lazy" allowfullscreen></iframe>',
    );

    const vimeoQuery = detectParsedEmbed(
      "https://player.vimeo.com/video/76979871?h=abc123xyz&autoplay=1#t=1m2s",
    );
    expect(renderEmbed(vimeoQuery!)).toBe(
      '<iframe src="https://player.vimeo.com/video/76979871?h=abc123xyz#t=1m2s" loading="lazy" allowfullscreen></iframe>',
    );
    expect(getEmbedPreviewUrl(vimeoQuery!)).toBe(
      "https://player.vimeo.com/video/76979871?h=abc123xyz#t=1m2s",
    );

    const vimeoPathHash = detectParsedEmbed("https://vimeo.com/76979871/abc123xyz#t=90s");
    expect(renderEmbed(vimeoPathHash!)).toBe(
      '<iframe src="https://player.vimeo.com/video/76979871?h=abc123xyz#t=90s" loading="lazy" allowfullscreen></iframe>',
    );
  });

  test("ignores originalUrl from another host and drops invalid hash or start time", () => {
    const spoofedYoutube = {
      provider: "youtube",
      id: "dQw4w9WgXcQ",
      originalUrl: "https://example.invalid/watch?v=dQw4w9WgXcQ&t=90",
    };
    expect(renderEmbed(spoofedYoutube)).toBe(
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" loading="lazy" allowfullscreen></iframe>',
    );
    expect(getEmbedPreviewUrl(spoofedYoutube)).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );

    const invalidYtTime = {
      provider: "youtube",
      id: "dQw4w9WgXcQ",
      originalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ&start=-5&t=notatime",
    };
    expect(renderEmbed(invalidYtTime)).toBe(
      '<iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" loading="lazy" allowfullscreen></iframe>',
    );
    expect(getEmbedPreviewUrl(invalidYtTime)).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );

    const invalidVimeoParams = {
      provider: "vimeo",
      id: "76979871",
      originalUrl: "https://player.vimeo.com/video/76979871?h=not-hex!#t=badtime",
    };
    expect(renderEmbed(invalidVimeoParams)).toBe(
      '<iframe src="https://player.vimeo.com/video/76979871" loading="lazy" allowfullscreen></iframe>',
    );
    expect(getEmbedPreviewUrl(invalidVimeoParams)).toBe(
      "https://player.vimeo.com/video/76979871",
    );
  });
});
