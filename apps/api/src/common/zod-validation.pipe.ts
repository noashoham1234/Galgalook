import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { z } from 'zod';

/** One problem in the request, with the same Hebrew message the form shows. */
export interface FieldError {
  path: string;
  message: string;
}

/**
 * Validates a request body with a shared Zod schema (the same one the web form
 * uses), so server and browser give the same Hebrew messages.
 * Usage: @Body(new ZodValidationPipe(loginSchema)) body: z.output<typeof loginSchema>
 */
export class ZodValidationPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    const errors: FieldError[] = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw new BadRequestException({ statusCode: 400, message: errors[0]?.message ?? 'הנתונים שנשלחו אינם תקינים', errors });
  }
}
