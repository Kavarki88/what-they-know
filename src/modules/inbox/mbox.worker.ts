import { MboxStreamAnalyzer } from './mbox';

// Bounded-memory streaming: a Gmail mbox can be tens of GB, but only the
// first maxMessages matter. Read 8MB slices with a streaming TextDecoder
// (multi-byte chars can straddle slice boundaries) and stop as soon as the
// analyzer has enough — a 25GB file reads only its first few dozen MB.
const CHUNK_BYTES = 8 * 1024 * 1024;

self.onmessage = async (e: MessageEvent<File>) => {
  const file = e.data;
  try {
    const analyzer = new MboxStreamAnalyzer(500);
    const decoder = new TextDecoder();

    for (let offset = 0; offset < file.size; offset += CHUNK_BYTES) {
      const buf = await file.slice(offset, offset + CHUNK_BYTES).arrayBuffer();
      const chunk = decoder.decode(buf, { stream: true });
      if (!analyzer.push(chunk)) break;
    }

    self.postMessage({ success: true, report: analyzer.finish() });
  } catch (err: unknown) {
    self.postMessage({
      success: false,
      error: err instanceof Error ? err.message : 'Error reading .mbox file'
    });
  }
};
