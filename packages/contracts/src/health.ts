import { z } from 'zod';

export const DEPENDENCY_NAMES = ['database', 'redis', 'search', 'storage'] as const;
export type DependencyName = (typeof DEPENDENCY_NAMES)[number];

export const DependencyCheckSchema = z.object({
  status: z.enum(['up', 'down']),
  latencyMs: z.number().int().nonnegative(),
  /** Short failure reason. Omitted in production. */
  error: z.string().optional(),
});
export type DependencyCheck = z.infer<typeof DependencyCheckSchema>;

/** GET /health/live: the process is running. */
export const LivenessResponseSchema = z
  .object({ status: z.literal('ok') })
  .meta({ id: 'LivenessResponse' });
export type LivenessResponse = z.infer<typeof LivenessResponseSchema>;

/** GET /health/ready: 200 when every dependency is up, 503 otherwise. */
export const ReadinessResponseSchema = z
  .object({
    status: z.enum(['ok', 'error']),
    checks: z.object({
      database: DependencyCheckSchema,
      redis: DependencyCheckSchema,
      search: DependencyCheckSchema,
      storage: DependencyCheckSchema,
    }),
  })
  .meta({ id: 'ReadinessResponse' });
export type ReadinessResponse = z.infer<typeof ReadinessResponseSchema>;
