/** Turns a thrown value into the message shown by the web error boundaries. */
export function formatBoundaryError(error: unknown): string {
  if (typeof error === "string") {
    return error;
  }

  try {
    if (
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof error.message === "string"
    ) {
      return error.message;
    }

    const message = String(error);
    return message === "[object Object]" ? "" : message;
  } catch {
    return "";
  }
}
