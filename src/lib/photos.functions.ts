import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Photo Library categories: general licensed stock photos, and photos McCoy's took itself. */
export const PHOTO_CATEGORIES = [
  { id: "stock", label: "Stock Photos" },
  { id: "mccoys", label: "McCoy's Photos" },
] as const;
export type PhotoCategory = (typeof PHOTO_CATEGORIES)[number]["id"];
const categorySchema = z.enum(["stock", "mccoys"]);

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Lists the library with short-lived thumbnail URLs. */
export const listPhotos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("photo_library").select("*").order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const { data: urls } = rows.length
      ? await context.supabase.storage.from("flyers").createSignedUrls(rows.map((r) => r.file_path), 3600)
      : { data: [] };
    return rows.map((row, i) => ({ ...row, url: urls?.[i]?.signedUrl ?? null }));
  });

// TODO(roles): only the marketing team should add, edit or remove library photos.
/**
 * Uploads one photo (already shrunk in the browser) and has Gemini write its description
 * and tags. If describing fails, the photo is still saved and can be described by hand.
 */
export const uploadLibraryPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: FormData) => { if (!(input instanceof FormData)) throw new Error("Choose a photo."); return input; })
  .handler(async ({ context, data }) => {
    const category = categorySchema.parse(data.get("category"));
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a photo.");
    if (file.size > MAX_BYTES) throw new Error("This photo is too large to upload.");
    const ext = TYPES[file.type];
    if (!ext) throw new Error("Upload a JPG, PNG or WebP photo.");
    const width = Number(data.get("width")) || 0;
    const height = Number(data.get("height")) || 0;
    const originalName = String(data.get("name") || file.name).slice(0, 200);

    const path = `photo-library/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await context.supabase.storage.from("flyers").upload(path, file, { contentType: file.type });
    if (uploadError) throw new Error(uploadError.message);

    let description = "";
    let tags: string[] = [];
    try {
      const { describePhoto } = await import("./ai.server");
      ({ description, tags } = await describePhoto(file));
    } catch (e) {
      console.error("Photo description failed", e);
    }

    const { data: row, error } = await context.supabase.from("photo_library").insert({
      category, file_path: path, file_name: originalName, width, height, description, tags, uploaded_by: context.userId,
    }).select("id").single();
    if (error) {
      await context.supabase.storage.from("flyers").remove([path]);
      throw new Error(error.message);
    }
    return { id: row.id, described: Boolean(description) };
  });

export const updateLibraryPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string; category?: PhotoCategory; description?: string; tags?: string[] }) =>
    z.object({
      id: z.string().uuid(),
      category: categorySchema.optional(),
      description: z.string().trim().max(400).optional(),
      tags: z.array(z.string().trim().toLowerCase().max(40)).max(12).optional(),
    }).parse(input))
  .handler(async ({ context, data }) => {
    const changes: { category?: string; description?: string; tags?: string[] } = {};
    if (data.category !== undefined) changes.category = data.category;
    if (data.description !== undefined) changes.description = data.description;
    if (data.tags !== undefined) changes.tags = data.tags;
    const { error } = await context.supabase.from("photo_library").update(changes).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteLibraryPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: row, error } = await context.supabase.from("photo_library").select("file_path").eq("id", data.id).single();
    if (error || !row) throw new Error("Photo not found.");
    const { error: removeError } = await context.supabase.storage.from("flyers").remove([row.file_path]);
    if (removeError) throw new Error(removeError.message);
    const { error: deleteError } = await context.supabase.from("photo_library").delete().eq("id", data.id);
    if (deleteError) throw new Error(deleteError.message);
    return { ok: true };
  });
