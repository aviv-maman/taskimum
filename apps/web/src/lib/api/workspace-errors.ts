import { z } from "zod";

const conflict = z.object({
  code: z.literal("FIELD_CONFLICT"),
  field: z.enum(["name", "timeZone"]),
});
const validation = z.object({
  code: z.enum(["custom", "too_small", "invalid_type"]),
  field: z.enum(["name.value", "timeZone.value"]),
});
type Detail = z.infer<typeof conflict> | z.infer<typeof validation>;

export function workspaceErrors(status: number, code: string, errors: unknown): Detail[] {
  const schema =
    status === 409 && code === "CONFLICT"
      ? conflict
      : status === 400 && code === "VALIDATION_ERROR"
        ? validation
        : undefined;
  const details: Detail[] = [];
  if (schema && Array.isArray(errors)) {
    for (const entry of errors) {
      const result = schema.safeParse(entry);
      if (result.success) details.push(result.data);
    }
  }

  return details;
}
