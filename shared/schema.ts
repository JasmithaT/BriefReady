import { z } from "zod";

export const ProjectTypeSchema = z.enum([
  "website",
  "app",
  "design",
  "content",
  "video",
  "other",
]);
export type ProjectType = z.infer<typeof ProjectTypeSchema>;

export const ItemStatusSchema = z.enum(["confirmed", "unclear", "missing"]);
export type ItemStatus = z.infer<typeof ItemStatusSchema>;

export const ItemCategorySchema = z.enum([
  "deliverable",
  "feature",
  "constraint",
  "date",
  "responsibility",
  "budget",
  "scope",
  "style",
  "other",
]);
export type ItemCategory = z.infer<typeof ItemCategorySchema>;

export const PrioritySchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type Priority = z.infer<typeof PrioritySchema>;

export const ItemSourceSchema = z.enum(["rules", "ai", "client-reply"]);
export type ItemSource = z.infer<typeof ItemSourceSchema>;

export const ItemSchema = z
  .object({
    id: z.string().min(1),
    status: ItemStatusSchema,
    category: ItemCategorySchema,
    title: z.string().min(1).max(200),
    quote: z.string().optional(),
    start: z.number().int().min(0).optional(),
    end: z.number().int().min(0).optional(),
    note: z.string().max(400).optional(),
    question: z.string().max(400).optional(),
    priority: PrioritySchema.optional(),
    source: ItemSourceSchema,
  })
  .superRefine((item, ctx) => {
    if (
      (item.status === "confirmed" || item.status === "unclear") &&
      (!item.quote || item.quote.trim().length === 0)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Items with status "${item.status}" must include a non-empty quote.`,
        path: ["quote"],
      });
    }
  });

export type Item = z.infer<typeof ItemSchema>;

export const ConflictKindSchema = z.enum([
  "quantity",
  "deadline",
  "budget",
  "scope",
]);
export type ConflictKind = z.infer<typeof ConflictKindSchema>;

export const ConflictQuoteSchema = z.object({
  quote: z.string().min(1),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
});
export type ConflictQuote = z.infer<typeof ConflictQuoteSchema>;

export const ConflictSchema = z.object({
  id: z.string().min(1),
  kind: ConflictKindSchema,
  title: z.string().min(1).max(200),
  quotes: z.tuple([ConflictQuoteSchema, ConflictQuoteSchema]),
  question: z.string().min(1).max(400),
  priority: z.literal(1),
  source: z.literal("rules"),
});
export type Conflict = z.infer<typeof ConflictSchema>;

export const DetectedLanguageSchema = z.enum(["en", "ta", "hi", "mixed"]);
export type DetectedLanguage = z.infer<typeof DetectedLanguageSchema>;

export const AnalysisSchema = z.object({
  projectType: ProjectTypeSchema,
  items: z.array(ItemSchema),
  rejectedCount: z.number().int().min(0),
  aiUsed: z.boolean(),
  conflicts: z.array(ConflictSchema).optional().default([]),
  language: DetectedLanguageSchema.optional().default("en"),
});
export type Analysis = z.infer<typeof AnalysisSchema>;

export const AnalyzeRequestSchema = z.object({
  text: z
    .string()
    .trim()
    .min(5, "Project request must be at least 5 characters.")
    .max(4000, "Project request must not exceed 4,000 characters."),
  projectType: ProjectTypeSchema.optional(),
});
export type AnalyzeRequest = z.infer<typeof AnalyzeRequestSchema>;

export const UpdateRequestSchema = z.object({
  originalText: z
    .string()
    .trim()
    .min(5, "Original request must be at least 5 characters.")
    .max(4000, "Original request must not exceed 4,000 characters."),
  replyText: z
    .string()
    .trim()
    .min(2, "Client reply must be at least 2 characters.")
    .max(4000, "Client reply must not exceed 4,000 characters."),
  existingAnalysis: AnalysisSchema,
});
export type UpdateRequest = z.infer<typeof UpdateRequestSchema>;

export const AIExtractedItemSchema = z.object({
  status: z.enum(["confirmed", "unclear", "missing"]),
  category: ItemCategorySchema,
  title: z.string().min(1).max(200),
  quote: z.string().optional(),
  note: z.string().max(400).optional(),
  question: z.string().max(400).optional(),
  priority: PrioritySchema.optional(),
});

export const AIResponseSchema = z.object({
  items: z.array(AIExtractedItemSchema),
});
export type AIResponse = z.infer<typeof AIResponseSchema>;
