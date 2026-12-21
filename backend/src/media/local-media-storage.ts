import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import express from 'express';
import type { INestApplication } from '@nestjs/common';
import { getLocalMediaBaseUrl, isLocalMediaEnabled } from './media-url';

export type MediaUploadResult = {
  secure_url: string;
  public_id: string;
};

// Extensions come from the validated MIME type, never from the client's
// file name, so stored names are always `<uuid>.<known extension>`.
const EXTENSION_BY_MIME_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-msvideo': 'avi',
};

const FOLDER_PATTERN = /^[a-z-]+$/;

export function getUploadsDirectory(env: NodeJS.ProcessEnv = process.env) {
  return path.resolve(
    env.LOCAL_UPLOADS_DIR || path.join(process.cwd(), 'uploads'),
  );
}

export async function saveLocalMedia(
  file: { buffer: Buffer; mimetype: string },
  folder: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<MediaUploadResult> {
  const baseUrl = getLocalMediaBaseUrl(env);
  if (!baseUrl) {
    throw new Error('Local media storage is not enabled.');
  }

  const extension = EXTENSION_BY_MIME_TYPE[file.mimetype];
  if (!extension || !FOLDER_PATTERN.test(folder)) {
    throw new Error('Unsupported local media upload.');
  }

  const fileName = `${randomUUID()}.${extension}`;
  const directory = path.join(getUploadsDirectory(env), folder);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, fileName), file.buffer, { flag: 'wx' });

  return {
    secure_url: `${baseUrl}${folder}/${fileName}`,
    public_id: `local/${folder}/${fileName}`,
  };
}

/**
 * Serves locally stored uploads at /uploads in development only. Files are
 * served without directory listings or dotfiles, and with a cross-origin
 * resource policy so the Vite dev server (another origin) can display them.
 */
export function registerLocalMediaRoutes(app: INestApplication) {
  if (!isLocalMediaEnabled()) {
    return;
  }

  app.use(
    '/uploads',
    express.static(getUploadsDirectory(), {
      index: false,
      dotfiles: 'deny',
      fallthrough: false,
      setHeaders: (response) => {
        response.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        response.setHeader('X-Content-Type-Options', 'nosniff');
      },
    }),
  );
}
