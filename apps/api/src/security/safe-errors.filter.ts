import { type ArgumentsHost, Catch, HttpException, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import type { Request, Response } from 'express';

export const SERVER_ERROR_MESSAGE = 'אירעה שגיאה בשרת. נסו שוב בעוד רגע.';

/** What is written to the log for an unexpected error: its kind and where – never its message. */
export function safeErrorLine(error: unknown, method: string, path: string): string {
  const name = error instanceof Error ? error.constructor.name : typeof error;
  const code = typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string' ? ` ${error.code}` : '';
  return `${name}${code} on ${method} ${path}`;
}

/**
 * Phase 6d – no patient data in the logs. Answers we raise on purpose (HttpException: 400, 404,
 * 409…) keep Nest's normal handling. Any other error is logged as its kind + method + path only
 * (a database error message can hold the values of a query, e.g. a patient's name; the query
 * string is left out too – a search may be a name) and answered with a plain 500.
 */
@Catch()
export class SafeErrorsFilter extends BaseExceptionFilter {
  private readonly logger = new Logger('Errors');

  override catch(exception: unknown, host: ArgumentsHost): void {
    if (exception instanceof HttpException || host.getType() !== 'http') {
      super.catch(exception, host);
      return;
    }
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();
    this.logger.error(safeErrorLine(exception, req.method, req.path));
    if (!res.headersSent) res.status(500).json({ statusCode: 500, message: SERVER_ERROR_MESSAGE });
  }
}
