import { z } from "zod/v4";

/** Rules for private file links that both the form and the server use. No database access here. */
export const MAX_PRIVATE_FILES = 12;

/** An https link with a real host and no embedded username or password, or null. */
export function safeExternalLink(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || !url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export const privateFileSchema = z.object({
  id: z.string().max(40).optional(),
  title: z.string().trim().min(1, "Give each private file a title.").max(120),
  description: z.string().trim().max(300).default(""),
  url: z.string().max(1000).superRefine((value, ctx) => {
    if (!safeExternalLink(value)) ctx.addIssue({ code: "custom", message: "Use a full link that starts with https://" });
  }).transform((value) => safeExternalLink(value) ?? value),
});

export const privateFilesSchema = z.object({ files: z.array(privateFileSchema).max(MAX_PRIVATE_FILES) });
