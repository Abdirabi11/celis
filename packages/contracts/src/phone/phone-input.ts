import { z } from 'zod';

/** Raw phone input as accepted by the API (parsed and normalised server-side). */
export const PhoneInputSchema = z.string().trim().min(6).max(32);
