import { z } from "zod";

export const jobSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  company: z.string().min(1),
  description: z.string().min(1),
  url: z.url({ protocol: /^https?$/ }),
  source: z.string().min(1),
  location: z.string(),
  country: z.enum(["US", "CA"]).optional(),
  salary: z.object({
    min: z.number().nonnegative(),
    max: z.number().nonnegative(),
    currency: z.enum(["USD", "CAD"]),
    unit: z.enum(["hour", "year"]),
  }).refine(({ min, max }) => min <= max, { message: "Invalid salary range" }).optional(),
  postedAt: z.string().optional(),
  validThrough: z.string().optional(),
  requisitionId: z.string().optional(),
  official: z.boolean().optional(),
  skills: z.array(z.string()).optional(),
});

export type Job = z.infer<typeof jobSchema>;

export const boardSlugPattern = /^[a-z\d][a-z\d_-]{0,79}$/i;
export const sourceSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["greenhouse", "lever"]),
  slug: z.string().regex(boardSlugPattern).transform(slug => slug.toLowerCase()),
  company: z.string().trim().min(1),
  country: z.enum(["US", "CA", "both"]),
  enabled: z.boolean(),
});

export type BoardSource = z.infer<typeof sourceSchema>;

export type LearningKind = "documentation" | "course" | "tutorial" | "video" | "practice" | "article";
export type LearningPrice = "free" | "paid" | "unknown";
export type LearningResource = {
  title: string;
  url: string;
  provider: string;
  kind: LearningKind;
  price: LearningPrice;
  checkedAt: string;
  reason: string;
  language: string;
  verification: "live" | "curated";
  sourceDate?: string;
  quality?: string;
  popularity?: string;
};
