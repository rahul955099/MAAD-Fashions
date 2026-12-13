/**
 * Checks that an uploaded video's first bytes match its declared MIME type,
 * so a renamed HTML, SVG or script file is refused even when the browser (or
 * an attacker) labels it as a video. The declared type alone is never trusted.
 *
 *  - MP4 / MOV: an ISO base media "box" at offset 4 ("ftyp", or for older
 *    QuickTime files "moov", "mdat", "wide", "free", "skip").
 *  - WebM: the EBML header 1A 45 DF A3.
 *  - AVI: "RIFF" .... "AVI ".
 */
const ISO_BOXES = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip']);

export function hasExpectedVideoSignature(
  buffer: Buffer,
  mimetype: string,
): boolean {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false;
  switch (mimetype) {
    case 'video/mp4':
      return buffer.toString('ascii', 4, 8) === 'ftyp';
    case 'video/quicktime':
      return ISO_BOXES.has(buffer.toString('ascii', 4, 8));
    case 'video/webm':
      return (
        buffer[0] === 0x1a &&
        buffer[1] === 0x45 &&
        buffer[2] === 0xdf &&
        buffer[3] === 0xa3
      );
    case 'video/x-msvideo':
      return (
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'AVI '
      );
    default:
      return false;
  }
}
