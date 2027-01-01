// The snapshots on the server's data channel come packed (raw deflate, ADR 0072), unpacked by the browser itself.

const FORMAT = "deflate-raw";

/** Whether this browser unpacks them (Chrome 103, Firefox 113, Safari 16.4); one that does not is sent plain JSON. */
export function canUnpack(): boolean {
  try {
    return new DecompressionStream(FORMAT) instanceof DecompressionStream;
  } catch {
    return false;
  }
}

/** The text that was packed; rejects when it was not. */
export const unpack = (packed: ArrayBuffer): Promise<string> =>
  new Response(new Blob([packed]).stream().pipeThrough(new DecompressionStream(FORMAT))).text();
