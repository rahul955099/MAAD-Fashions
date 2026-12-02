const CONTENT_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export const MAX_CONTENT_IMAGE_SIZE = 5 * 1024 * 1024;

export function isContentImageMimeType(mimetype: string): boolean {
  return CONTENT_IMAGE_MIME_TYPES.has(mimetype);
}

export function isValidContentImage(file: {
  buffer: Buffer;
  mimetype: string;
}): boolean {
  if (
    !Buffer.isBuffer(file.buffer) ||
    file.buffer.length === 0 ||
    file.buffer.length > MAX_CONTENT_IMAGE_SIZE ||
    !isContentImageMimeType(file.mimetype)
  ) {
    return false;
  }

  if (file.mimetype === 'image/jpeg' || file.mimetype === 'image/jpg') {
    return (
      file.buffer.length >= 3 &&
      file.buffer[0] === 0xff &&
      file.buffer[1] === 0xd8 &&
      file.buffer[2] === 0xff
    );
  }

  if (file.mimetype === 'image/png') {
    return (
      file.buffer.length >= 8 &&
      file.buffer
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    );
  }

  return (
    file.buffer.length >= 12 &&
    file.buffer.toString('ascii', 0, 4) === 'RIFF' &&
    file.buffer.toString('ascii', 8, 12) === 'WEBP'
  );
}

export function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) {
    return false;
  }

  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      Boolean(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

export function isSafeCollectionLink(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) {
    return false;
  }

  const link = value.trim();

  if (
    link.startsWith('/') &&
    !link.startsWith('//') &&
    !link.includes('\\') &&
    !/[\u0000-\u001f]/.test(link)
  ) {
    return true;
  }

  return isHttpsUrl(link);
}
