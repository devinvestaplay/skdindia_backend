import { BadRequestException } from '@nestjs/common';
import type { MediaType } from '../../generated/prisma/client.js';

export interface UploadedFilePayload {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const MIME_TO_TYPE: Record<string, MediaType> = {
  'image/jpeg': 'IMAGE',
  'image/png': 'IMAGE',
  'image/webp': 'IMAGE',
  'image/svg+xml': 'SVG',
  'video/mp4': 'VIDEO',
  'video/webm': 'VIDEO',
  'application/pdf': 'DOCUMENT',
};

function matchesMagicBytes(mime: string, buf: Buffer): boolean {
  if (mime === 'image/jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47
    );
  }
  if (mime === 'image/webp') {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mime === 'application/pdf') {
    return buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  if (mime === 'video/mp4') {
    return buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
  }
  if (mime === 'video/webm') {
    return (
      buf.length >= 4 &&
      buf[0] === 0x1a &&
      buf[1] === 0x45 &&
      buf[2] === 0xdf &&
      buf[3] === 0xa3
    );
  }
  if (mime === 'image/svg+xml') {
    const text = buf.toString('utf8');
    if (!/<svg\b/i.test(text)) {
      return false;
    }
    if (
      /<script\b/i.test(text) ||
      /javascript:/i.test(text) ||
      /\bon[a-z]+\s*=/i.test(text) ||
      /<foreignObject\b/i.test(text)
    ) {
      throw new BadRequestException(
        'SVG contains disallowed active script or event-handler content',
      );
    }
    return true;
  }
  return false;
}

export function validateUploadedMediaFile(
  file: UploadedFilePayload | undefined,
): MediaType {
  if (!file) {
    throw new BadRequestException('File is required');
  }

  const mediaType = MIME_TO_TYPE[file.mimetype];
  if (!mediaType) {
    throw new BadRequestException(
      `Unsupported file type "${file.mimetype}". Allowed: JPEG, PNG, WebP, SVG, MP4, WebM, PDF.`,
    );
  }

  const maxBytes = mediaType === 'VIDEO' ? 25 * 1024 * 1024 : 10 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new BadRequestException(
      `File size exceeds limit (${Math.round(maxBytes / (1024 * 1024))} MB max)`,
    );
  }

  if (!matchesMagicBytes(file.mimetype, file.buffer)) {
    throw new BadRequestException(
      `File content signature does not match declared type "${file.mimetype}"`,
    );
  }

  return mediaType;
}
