import { fireEvent, render, waitFor } from "@testing-library/svelte";
import { describe, expect, it, vi } from "vitest";

import FileUpload from "../src/FileUpload.svelte";

describe("FileUpload accessibility (svelte)", () => {
  it("links describedBy to the native file control", () => {
    const { container } = render(FileUpload, {
      props: { describedBy: "licence-file-message" },
    });
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    expect(input.getAttribute("aria-describedby")).toBe("licence-file-message");
    expect(
      container.querySelector(".poodle-file-upload__dropzone")?.getAttribute("aria-describedby"),
    ).toBe("licence-file-message");
  });

  it("drops compressed files that finish after unmount", async () => {
    const createObjectURL = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fake");
    const revokeObjectURL = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const onChange = vi.fn();
    const onUpload = vi.fn();
    const images: Array<{ onload: (() => void) | null; onerror: (() => void) | null }> = [];
    const OriginalImage = globalThis.Image;
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    const originalToBlob = HTMLCanvasElement.prototype.toBlob;

    class StubImage {
      width = 100;
      height = 100;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      src = "";
      constructor() {
        images.push(this);
      }
    }

    vi.stubGlobal("Image", StubImage);
    HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: vi.fn() })) as never;
    let triggerBlob!: (blob: Blob | null) => void;
    HTMLCanvasElement.prototype.toBlob = ((callback: BlobCallback) => {
      triggerBlob = callback;
    }) as never;

    try {
      const { container, unmount } = render(FileUpload, {
        props: { compress: true, showPreview: true, onChange, onUpload },
      });
      const input = container.querySelector('input[type="file"]') as HTMLInputElement;
      const file = new File(["0123456789"], "photo.png", { type: "image/png" });
      Object.defineProperty(input, "files", { value: [file], configurable: true });
      await fireEvent.change(input);

      await waitFor(() => expect(images).toHaveLength(1));
      images[0]!.onload?.();
      await waitFor(() => expect(triggerBlob).toBeDefined());
      createObjectURL.mockClear();

      unmount();
      triggerBlob(new Blob(["1"], { type: "image/png" }));
      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(onChange).not.toHaveBeenCalled();
      expect(onUpload).not.toHaveBeenCalled();
      expect(createObjectURL).not.toHaveBeenCalled();
    } finally {
      vi.stubGlobal("Image", OriginalImage);
      HTMLCanvasElement.prototype.getContext = originalGetContext;
      HTMLCanvasElement.prototype.toBlob = originalToBlob;
      createObjectURL.mockRestore();
      revokeObjectURL.mockRestore();
    }
  });
});
