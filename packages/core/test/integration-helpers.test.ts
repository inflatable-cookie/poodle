import { describe, expect, test, mock, spyOn } from "bun:test";
import {
  compressImage,
  fileTypeAccepted,
  formatFileSize,
  validateUploadFile,
} from "../src/file-upload";
import {
  detectParsedEmbed,
  getThumbnailUrl,
  lookupMeta,
  parseEmbed,
  renderEmbed,
} from "../src/embed-input";
import { decodeDockPanelSubject, encodeDockPanelSubject } from "../src/dock-panel-drag";

describe("file upload", () => {
  test("validates size, type, then custom rule with native rejection copy", () => {
    const file = new File(["12345"], "photo.PNG", { type: "image/png" });
    const validate = mock(() => "custom rejection");
    expect(validateUploadFile({ file, maxSize: 4, accept: ".txt", validate })).toBe(
      "File too large. Maximum size is 4 B",
    );
    expect(validateUploadFile({ file, maxSize: 5, accept: ".txt", validate })).toBe(
      "File type not accepted. Accepted types: .txt",
    );
    expect(validate).not.toHaveBeenCalled();
    expect(validateUploadFile({ file, maxSize: 5, accept: "image/*", validate })).toBe(
      "custom rejection",
    );
    expect(validate).toHaveBeenCalledTimes(1);
    expect(fileTypeAccepted(" .png, text/* ", file.name, file.type)).toBe(true);
    expect(fileTypeAccepted(".name", "name.", "")).toBe(false);
    expect(fileTypeAccepted(".", "name.", "")).toBe(true);
    expect(formatFileSize(1280)).toBe("1.3 KB");
    expect(formatFileSize(1024 ** 4)).toBe("1024 GB");
  });

  test("empty MIME and accept tokens do not bypass validation", () => {
    const file = new File(["x"], "machine.txt");
    for (const accept of ["", " ", ".lic,", ",.lic"]) {
      expect(validateUploadFile({ file, maxSize: 10, accept })).toBe(
        `File type not accepted. Accepted types: ${accept}`,
      );
    }
    expect(fileTypeAccepted(".lic,", "machine.lic", "")).toBe(true);
    expect(fileTypeAccepted("*,", file.name, "")).toBe(true);
    expect(fileTypeAccepted(".É", "machine.é", "")).toBe(true);
  });

  test("skips unsupported images and cleans up after compression or failure", async () => {
    const originalImage = globalThis.Image;
    const originalDocument = globalThis.document;
    const create = spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    const revoke = spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    let mode: "success" | "null" | "error" | "throw" = "success";
    class FakeImage {
      width = 4000;
      height = 2000;
      onload = () => {};
      onerror = () => {};
      set src(_value: string) {
        if (mode === "error") this.onerror();
        else this.onload();
      }
    }
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        drawImage: () => {
          if (mode === "throw") throw new Error();
        },
      }),
      toBlob: (callback: (blob: Blob | null) => void) =>
        callback(mode === "null" ? null : new Blob(["x"], { type: "image/png" })),
    };
    Object.assign(globalThis, { Image: FakeImage, document: { createElement: () => canvas } });
    try {
      const file = new File(["123456"], "x.jpg", { type: "image/jpeg" });
      const result = await compressImage(file);
      expect(result.size).toBe(1);
      expect(result.type).toBe("image/png");
      expect([canvas.width, canvas.height]).toEqual([1920, 960]);
      for (mode of ["null", "error", "throw"] as const)
        expect(await compressImage(file)).toBe(file);
      expect(revoke).toHaveBeenCalledTimes(4);
      const gif = new File(["x"], "x.gif", { type: "image/gif" });
      expect(await compressImage(gif)).toBe(gif);
      expect(create).toHaveBeenCalledTimes(4);
    } finally {
      Object.assign(globalThis, { Image: originalImage, document: originalDocument });
      create.mockRestore();
      revoke.mockRestore();
    }
  });
});

describe("embed helpers", () => {
  test("preserves iframe markup while resolving its provider", () => {
    for (const [src, provider, id, expectedHtml] of [
      [
        "https://www.youtube.com/embed/abc-1",
        "youtube",
        "abc-1",
        '<iframe src="https://www.youtube.com/embed/abc-1" width="640" height="360" loading="lazy" allowfullscreen></iframe>',
      ],
      [
        "https://player.vimeo.com/video/123",
        "vimeo",
        "123",
        '<iframe src="https://player.vimeo.com/video/123" width="640" height="360" loading="lazy" allowfullscreen></iframe>',
      ],
      [
        "https://embeds.audioboom.com/posts/456/embed/v5",
        "audioboom",
        "456",
        '<iframe src="https://embeds.audioboom.com/posts/456/embed/v5" width="640" height="360" loading="lazy"></iframe>',
      ],
    ] as const) {
      const html = `<iframe src="${src}" width="640" height="360"></iframe>`;
      const parsed = detectParsedEmbed(html);
      expect(parsed).toMatchObject({
        provider,
        id,
        originalUrl: src,
        originalEmbed: html,
        width: 640,
        height: 360,
      });
      expect(parsed && renderEmbed(parsed)).toBe(expectedHtml);
    }
    expect(parseEmbed("https://example.invalid", { allowGeneric: false }).error).toBe(
      "Generic embeds are not allowed",
    );
    expect(parseEmbed("https://youtu.be/abc", { allowedProviders: ["vimeo"] }).error).toBe(
      'Provider "youtube" is not allowed',
    );
  });
  test("thumbnail variants and provider metadata are mapped safely", async () => {
    for (const [quality, name] of [
      ["default", "default"],
      ["medium", "mqdefault"],
      ["high", "hqdefault"],
      ["max", "maxresdefault"],
    ] as const) {
      expect(getThumbnailUrl({ provider: "youtube", id: "abc" }, quality)).toBe(
        `https://img.youtube.com/vi/abc/${name}.jpg`,
      );
    }
    expect(getThumbnailUrl({ provider: "vimeo", id: "1" })).toBeNull();
    const fetchMock = spyOn(globalThis, "fetch");
    try {
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            title: "Title",
            duration: "bad",
            thumbnail_url: 7,
            author_name: "Author",
          }),
        ),
      );
      expect(await lookupMeta({ provider: "youtube", id: "a b" })).toEqual({
        title: "Title",
        description: undefined,
        duration: undefined,
        thumbnailUrl: undefined,
        authorName: "Author",
      });
      expect(String(fetchMock.mock.calls[0]?.[0])).toContain(
        encodeURIComponent("https://www.youtube.com/watch?v=a b"),
      );
      fetchMock.mockResolvedValueOnce(new Response("null"));
      expect(await lookupMeta({ provider: "vimeo", id: "1" })).toBeNull();
      fetchMock.mockResolvedValueOnce(new Response("bad json"));
      expect(await lookupMeta({ provider: "audioboom", id: "1" })).toBeNull();
      fetchMock.mockResolvedValueOnce(new Response("error", { status: 500 }));
      expect(await lookupMeta({ provider: "youtube", id: "1" })).toBeNull();
      expect(await lookupMeta({ provider: "generic", id: "1" })).toBeNull();
    } finally {
      fetchMock.mockRestore();
    }
  });
});

describe("dock panel codec", () => {
  test("round trips separators, escapes, Unicode and empty fields", () => {
    for (const subject of [
      { panelId: "a|b%☃", sourceEdge: "left/right", sourceZone: 'z"&|' },
      { panelId: "", sourceEdge: "", sourceZone: "" },
    ]) {
      expect(decodeDockPanelSubject(encodeDockPanelSubject(subject))).toEqual(subject);
    }
  });
  test("refuses foreign, malformed and invalid encodings", () => {
    for (const id of [
      "a|b|c",
      "poodle-panel:a|b",
      "poodle-panel:a|b|c|d",
      "poodle-panel:%ZZ|b|c",
      "poodle-panel:%E0%A4|b|c",
    ])
      expect(decodeDockPanelSubject(id)).toBeNull();
  });
});
