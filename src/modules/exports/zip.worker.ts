import JSZip from 'jszip';
import { detectSource } from '../../core/source';
import { discoverArchive } from '../../core/discover';
import { parseMeta } from './meta';
import { parseGoogle } from './google';

self.onmessage = async (e: MessageEvent<ArrayBuffer | File>) => {
  const progress = (label: string) => self.postMessage({ progress: label });

  try {
    progress('Unpacking archive…');
    const zip = await JSZip.loadAsync(e.data);
    const paths = Object.keys(zip.files);
    const read = (p: string) => zip.files[p].async('string');

    const source = detectSource(paths);

    // Wrong-archive state (roadmap 3.1): fail with guidance, never render a
    // silent empty result.
    if (source === 'unknown') {
      self.postMessage({
        success: false,
        error:
          'This archive doesn\'t look like a Google Takeout or Meta export. ' +
          'Drop the original .zip from takeout.google.com (Google) or the "Download Your Information" export (Facebook/Instagram). ' +
          'A Gmail .mbox file goes in Module 3 below instead.',
      });
      return;
    }

    progress('Scanning archive contents…');
    const discovery = await discoverArchive(zip);

    const result =
      source === 'meta'   ? await parseMeta(paths, read)   :
      await parseGoogle(paths, read, zip, discovery, progress);

    // Partial-data state: recognized the source but found nothing to analyze.
    if (source === 'google') {
      const g = result as { acts?: unknown[]; totalLocationPoints?: number };
      if ((g.acts?.length ?? 0) === 0 && (g.totalLocationPoints ?? 0) === 0) {
        self.postMessage({
          success: false,
          error:
            'This is a Google export, but it contains no activity data to analyze. ' +
            'When creating the Takeout, include "My Activity" (and optionally Timeline and Chrome).',
        });
        return;
      }
    }

    self.postMessage({ success: true, source, result });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('zip.worker extraction error:', err);
    self.postMessage({
      success: false,
      error: msg
    });
  }
};
