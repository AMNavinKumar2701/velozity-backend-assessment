

import { Response } from 'express';
import type { ApiSuccessResponse, ApiErrorResponse, PaginationMeta } from '../types';
export function sendSuccess<T>(
  res: Response,
  data: T,
  statusCode = 200,
  meta?: { pagination?: PaginationMeta; [key: string]: unknown }
): Response {
  const body: ApiSuccessResponse<T> = {
    success: true,
    data,
    ...(meta ? { meta } : {}),
  };
  return res.status(statusCode).json(body);
}
export function sendError(
  res: Response,
  statusCode: number,
  code: string,
  message: string,
  details?: unknown
): Response {
  const body: ApiErrorResponse = {
    success: false,
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  };
  return res.status(statusCode).json(body);
}

export function encodeCursor(value: string): string {
  return Buffer.from(value).toString('base64url');
}

export function decodeCursor(cursor: string): string | null {
  try {
    return Buffer.from(cursor, 'base64url').toString('utf8');
  } catch {
    return null;
  }
}

export function buildPaginationMeta<T>(
  items: T[],
  limit: number,
  getCursor: (item: T) => string
): PaginationMeta {
  const hasNextPage = items.length > limit;

  const nextCursor = hasNextPage
    ? encodeCursor(getCursor(items[limit - 1]))
    : null;

  return {
    hasNextPage,
    nextCursor,
    limit,
  };
}
