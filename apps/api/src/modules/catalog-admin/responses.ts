import { ErrorResponseSchema } from '@celis/contracts';

const error = (status: number, description?: string) => ({
  status,
  standardSchema: ErrorResponseSchema,
  ...(description === undefined ? {} : { description }),
});

export const INVALID = error(400, 'VALIDATION_FAILED');
export const NOT_FOUND = error(404);
export const CONFLICT = error(409, 'CONFLICT: `details.reason` is one of CATALOG_CONFLICTS');
export const IN_USE = error(409, 'ATTRIBUTE_IN_USE: `details` has the numbers');
