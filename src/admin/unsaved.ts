import type { PostInput } from "../types";

/**
 * Writing the server doesn't have yet, kept in this browser until it's saved.
 * It survives following a link, closing the tab, and a sign-in that expired
 * while writing. One copy per post, and one for a post that isn't saved at all.
 */
export interface Unsaved {
  form: PostInput;
  tagsText: string;
  /** When it was typed, in milliseconds. */
  at: number;
  /** The saved version it started from (its updatedAt), if there was one. */
  base?: string;
}

const key = (slug: string | undefined) => `alaarab:unsaved:${slug ?? ""}`;

// Storage can be full or turned off; the editor still works without it.

export function readUnsaved(slug: string | undefined): Unsaved | null {
  try {
    const kept = JSON.parse(localStorage.getItem(key(slug)) ?? "null") as Unsaved | null;
    return kept && typeof kept.form?.source === "string" && typeof kept.tagsText === "string" ? kept : null;
  } catch {
    return null;
  }
}

export function keepUnsaved(slug: string | undefined, unsaved: Unsaved): void {
  try {
    localStorage.setItem(key(slug), JSON.stringify(unsaved));
  } catch {
    // Leaving the page still warns.
  }
}

export function dropUnsaved(slug: string | undefined): void {
  try {
    localStorage.removeItem(key(slug));
  } catch {
    // Nothing was kept.
  }
}
