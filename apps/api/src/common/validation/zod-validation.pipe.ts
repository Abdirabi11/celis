import { Injectable, StandardSchemaValidationPipe } from '@nestjs/common';

import { ERROR_CODES } from '@celis/contracts';
import type { ValidationIssue } from '@celis/contracts';

import { AppError } from '../errors/app-error.js';

import type { StandardSchemaV1 } from '@standard-schema/spec';

/** Converts Standard Schema issues (Zod issues, in practice) to the public shape. */
export function toValidationIssues(issues: readonly StandardSchemaV1.Issue[]): ValidationIssue[] {
  return issues.map((issue) => {
    const path = (issue.path ?? [])
      .map((segment) => (typeof segment === 'object' ? segment.key : segment))
      .map(String)
      .join('.');
    const code = (issue as { code?: unknown }).code;
    return { path, message: issue.message, code: typeof code === 'string' ? code : 'invalid' };
  });
}

/**
 * Global validation pipe. Route params declare their Zod schema (shared from
 * `@celis/contracts`) with Nest's built-in option, e.g.
 * `@Body({ schema: CreateListingSchema }) body: CreateListingInput`.
 * Parameters without a schema pass through untouched. The parsed (and
 * transformed) value is what the handler receives.
 */
@Injectable()
export class ZodValidationPipe extends StandardSchemaValidationPipe {
  constructor() {
    super({
      transform: true,
      exceptionFactory: (issues) =>
        new AppError(ERROR_CODES.VALIDATION_FAILED, 'Request validation failed', {
          details: toValidationIssues(issues),
        }),
    });
  }
}
