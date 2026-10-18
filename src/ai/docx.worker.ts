import { readDocxText } from "./docxText";

self.onmessage = async (
  event: MessageEvent<{ bytes: ArrayBuffer; cap: number }>,
) => {
  try {
    const result = await readDocxText(event.data.bytes, event.data.cap);
    self.postMessage({ ok: true, ...result });
  } catch {
    self.postMessage({ ok: false });
  }
};
