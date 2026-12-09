/**
 * Reports the progress of a download.
 *
 * @param loaded - The downloaded bytes
 * @param total - The size of the download in bytes, 0 if unknown
 */
export type ProgressCallback = (loaded: number, total: number) => void;

/**
 * Downloads files in parallel.
 *
 * The total of the progress is the sum of the Content-Length headers: 0 if any of them is
 * missing, and less than the downloaded bytes if the responses are compressed.
 *
 * @param urls - The URLs of the files
 * @param onProgress - Called whenever bytes have been downloaded
 * @returns A promise that resolves with the content of the files, in the order of the URLs
 */
export async function downloadFiles(
  urls: string[],
  onProgress?: ProgressCallback,
): Promise<Uint8Array[]> {
  const responses = await Promise.all(
    urls.map(async (url) => {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText} (${url})`);
      }
      return response;
    }),
  );
  const sizes = responses.map(
    (response) => Number(response.headers.get("Content-Length")) || 0,
  );
  const total = sizes.includes(0)
    ? 0
    : sizes.reduce((sum, size) => sum + size, 0);
  let loaded = 0;
  return Promise.all(
    responses.map(async (response) => {
      if (!response.body) return new Uint8Array(await response.arrayBuffer());
      const counted = response.body.pipeThrough(
        new TransformStream<Uint8Array, Uint8Array>({
          transform(chunk, controller) {
            loaded += chunk.byteLength;
            onProgress?.(loaded, total);
            controller.enqueue(chunk);
          },
        }),
      );
      return new Uint8Array(await new Response(counted).arrayBuffer());
    }),
  );
}
