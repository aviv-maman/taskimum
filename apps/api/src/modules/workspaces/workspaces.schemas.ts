import { z } from "zod";
import { workspaceZone } from "./workspaces.service.ts";

const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });
const name = z
  .string()
  .refine((value) => value.isWellFormed() && !/[\p{Cc}\p{Zl}\p{Zp}]/u.test(value))
  .pipe(z.string().trim().min(1))
  .refine((value) => Buffer.byteLength(value) <= 2048, { abort: true })
  .refine((value) => Array.from(graphemes.segment(value)).length <= 100);
const zone = z.string().refine((value) => workspaceZone(value) !== undefined);
const slug = z
  .string()
  .length(27)
  .regex(/^ws-[0-9a-f]{24}$/);
export const params = z.strictObject({ slug });
export const workspace = z
  .strictObject({ name: z.string(), slug, timeZone: z.string() })
  .meta({ id: "Workspace" });
export const patch = z
  .strictObject({
    name: z.strictObject({ original: z.string(), value: name }).optional(),
    timeZone: z.strictObject({ original: z.string(), value: zone }).optional(),
  })
  .refine((value) => value.name !== undefined || value.timeZone !== undefined)
  .meta({ minProperties: 1 });
