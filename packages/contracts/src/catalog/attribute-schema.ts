import { z } from 'zod';

/** Longest accepted text value when an attribute sets no maxLength of its own. */
export const DEFAULT_TEXT_MAX_LENGTH = 200;

const base = {
  /** Key in the listing's `attributes` object. Stable; never translated. */
  key: z.string(),
  label: z.string(),
  required: z.boolean(),
  filterable: z.boolean(),
  /** Display unit, e.g. "GB" or "%". */
  unit: z.string().nullable(),
  sortOrder: z.number().int(),
};

const optionList = z.array(z.object({ value: z.string(), label: z.string() }));

// Strict: a typo in a rule ("maxLenght") must be noticed, not ignored.
export const RangeRulesSchema = z.strictObject({
  min: z.number().optional(),
  max: z.number().optional(),
});
export const BoolRulesSchema = z.strictObject({
  /** The only accepted value, e.g. cosmetics must be sealed. */
  mustBe: z.boolean().optional(),
});
export const TextRulesSchema = z.strictObject({
  minLength: z.number().int().nonnegative().optional(),
  maxLength: z.number().int().positive().optional(),
});
export const EnumRulesSchema = z.strictObject({});

/** The rules each attribute type understands (`category_attributes.validation`). */
export const ATTRIBUTE_RULES = {
  enum: EnumRulesSchema,
  multi_enum: EnumRulesSchema,
  int: RangeRulesSchema,
  decimal: RangeRulesSchema,
  bool: BoolRulesSchema,
  text: TextRulesSchema,
} as const;
export type AttributeType = keyof typeof ATTRIBUTE_RULES;

/** One dynamic field of a category: enough to draw the form and to validate it. */
export const AttributeSchemaSchema = z
  .discriminatedUnion('type', [
    z.object({ ...base, type: z.literal('enum'), options: optionList }),
    z.object({ ...base, type: z.literal('multi_enum'), options: optionList }),
    z.object({ ...base, type: z.literal('int'), validation: RangeRulesSchema }),
    z.object({ ...base, type: z.literal('decimal'), validation: RangeRulesSchema }),
    z.object({ ...base, type: z.literal('bool'), validation: BoolRulesSchema }),
    z.object({ ...base, type: z.literal('text'), validation: TextRulesSchema }),
  ])
  .meta({ id: 'CategoryAttribute' });
export type AttributeSchema = z.infer<typeof AttributeSchemaSchema>;
