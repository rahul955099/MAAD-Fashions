import { hasExpectedVideoSignature } from './video-signature';

const pad = (head: Buffer) => Buffer.concat([head, Buffer.alloc(16)]);
const mp4 = pad(Buffer.from([0, 0, 0, 0x18, ...Buffer.from('ftypisom')]));
const mov = pad(Buffer.from([0, 0, 0, 0x08, ...Buffer.from('wide')]));
const webm = pad(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
const avi = pad(
  Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from([0, 0, 0, 0]),
    Buffer.from('AVI '),
  ]),
);
const html = pad(Buffer.from('<html><script>alert(1)</script>'));

describe('hasExpectedVideoSignature', () => {
  it('accepts real video headers for their declared type', () => {
    expect(hasExpectedVideoSignature(mp4, 'video/mp4')).toBe(true);
    expect(hasExpectedVideoSignature(mp4, 'video/quicktime')).toBe(true);
    expect(hasExpectedVideoSignature(mov, 'video/quicktime')).toBe(true);
    expect(hasExpectedVideoSignature(webm, 'video/webm')).toBe(true);
    expect(hasExpectedVideoSignature(avi, 'video/x-msvideo')).toBe(true);
  });

  it('refuses content that does not match the declared type', () => {
    expect(hasExpectedVideoSignature(html, 'video/mp4')).toBe(false);
    expect(hasExpectedVideoSignature(html, 'video/webm')).toBe(false);
    expect(hasExpectedVideoSignature(webm, 'video/mp4')).toBe(false);
    expect(hasExpectedVideoSignature(mov, 'video/mp4')).toBe(false);
    expect(hasExpectedVideoSignature(mp4, 'video/x-msvideo')).toBe(false);
  });

  it('refuses unknown types and too-short files', () => {
    expect(hasExpectedVideoSignature(mp4, 'image/svg+xml')).toBe(false);
    expect(hasExpectedVideoSignature(Buffer.from('ftyp'), 'video/mp4')).toBe(
      false,
    );
  });
});
