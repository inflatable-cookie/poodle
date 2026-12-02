import { acceptTokens, mediaTypeAccepted } from "./accept-rule";

export interface ImageCompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number;
  format?: "image/jpeg" | "image/png" | "image/webp";
}

export interface FileUploadValidationError {
  file: File;
  message: string;
}

export const DEFAULT_COMPRESSION: ImageCompressionOptions = {
  maxWidth: 1920,
  maxHeight: 1080,
  quality: 0.85,
};

export function generateFileUploadId(): string {
  return `file-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export function formatFileSize(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) {
    return "";
  }
  if (bytes === 0) {
    return "0 B";
  }
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return `${Number.parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

/**
 * Whether `accept` admits a file, by name and declared media type alone.
 *
 * Split out of the `File` form because the same vocabulary (`.ext`,
 * `type/*`, an exact media type) has to answer for an *inbound* external
 * drag, where the platform gives display metadata and no `File` at all. One
 * matcher, so a rule that admits an upload admits the same drop.
 */
export function fileTypeAccepted(accept: string, name: string, mediaType: string): boolean {
  const fileExtension = `.${name.split(".").pop()?.toLowerCase()}`;

  return acceptTokens(accept).some(
    (token) =>
      token !== "" &&
      (token.startsWith(".")
        ? fileExtension === token.toLowerCase()
        : token === "*" || (mediaType !== "" && mediaTypeAccepted(token, mediaType))),
  );
}

function isAcceptedFileType(file: File, accept: string): boolean {
  return fileTypeAccepted(accept, file.name, file.type);
}

export function validateUploadFile({
  file,
  maxSize,
  accept,
  validate,
}: {
  file: File;
  maxSize: number;
  accept: string;
  validate?: (file: File) => string | null;
}): string | null {
  if (file.size > maxSize) {
    return `File too large. Maximum size is ${formatFileSize(maxSize)}`;
  }

  if (accept !== "*" && !isAcceptedFileType(file, accept)) {
    return `File type not accepted. Accepted types: ${accept}`;
  }

  return validate ? validate(file) : null;
}

export async function compressImage(
  file: File,
  options: ImageCompressionOptions = DEFAULT_COMPRESSION,
): Promise<File> {
  if (!file.type.startsWith("image/")) {
    return file;
  }

  if (file.type === "image/svg+xml" || file.type === "image/gif") {
    return file;
  }

  const { maxWidth = 1920, maxHeight = 1080, quality = 0.85, format } = options;

  return new Promise((resolve) => {
    let objectUrl: string | undefined;
    const finish = (result: File) => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
      resolve(result);
    };

    try {
      const img = new Image();
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxWidth || height > maxHeight) {
            const ratio = Math.min(maxWidth / width, maxHeight / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          canvas.width = width;
          canvas.height = height;
          if (!ctx) {
            finish(file);
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          const outputFormat = format || (file.type === "image/png" ? "image/png" : "image/jpeg");
          canvas.toBlob(
            (blob) => {
              finish(
                blob && blob.size < file.size
                  ? new File([blob], file.name, { type: blob.type, lastModified: Date.now() })
                  : file,
              );
            },
            outputFormat,
            quality,
          );
        } catch {
          finish(file);
        }
      };
      img.onerror = () => finish(file);
      objectUrl = URL.createObjectURL(file);
      img.src = objectUrl;
    } catch {
      finish(file);
    }
  });
}
