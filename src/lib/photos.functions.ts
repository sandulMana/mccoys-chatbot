import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Photo Library, stored in the existing asset_library table and its `library/` storage
 * folder (no extra migration needed). Library photos use categories "photo:stock" and
 * "photo:mccoys", are hidden from the Asset Library screen, and keep their description,
 * tags and size as JSON in the `title` column.
 */
export const PHOTO_CATEGORIES = [
  { id: "stock", label: "Stock Photos" },
  { id: "mccoys", label: "McCoy's Photos" },
] as const;
export type PhotoCategory = (typeof PHOTO_CATEGORIES)[number]["id"];
export const PHOTO_CATEGORY_PREFIX = "photo:";
const categorySchema = z.enum(["stock", "mccoys"]);

type PhotoMeta = { d: string; t: string[]; w: number; h: number };
export function encodePhotoMeta(meta: PhotoMeta) { return JSON.stringify(meta); }
export function decodePhotoMeta(title: string): PhotoMeta {
  try {
    const m = JSON.parse(title) as Partial<PhotoMeta>;
    return { d: String(m.d ?? ""), t: Array.isArray(m.t) ? m.t.map(String) : [], w: Number(m.w) || 0, h: Number(m.h) || 0 };
  } catch {
    return { d: title, t: [], w: 0, h: 0 };
  }
}

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Lists the library with short-lived thumbnail URLs. */
export const listPhotos = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase.from("asset_library").select("*")
      .like("category", `${PHOTO_CATEGORY_PREFIX}%`).order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    const { data: urls } = rows.length
      ? await context.supabase.storage.from("flyers").createSignedUrls(rows.map((r) => r.file_path), 3600)
      : { data: [] };
    return rows.map((row, i) => {
      const meta = decodePhotoMeta(row.title);
      return {
        id: row.id, category: row.category.slice(PHOTO_CATEGORY_PREFIX.length) as PhotoCategory,
        description: meta.d, tags: meta.t, width: meta.w, height: meta.h,
        file_name: row.file_name, created_at: row.created_at, url: urls?.[i]?.signedUrl ?? null,
      };
    });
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

    const path = `library/photos/${crypto.randomUUID()}.${ext}`;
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

    const { data: row, error } = await context.supabase.from("asset_library").insert({
      title: encodePhotoMeta({ d: description, t: tags, w: width, h: height }),
      category: PHOTO_CATEGORY_PREFIX + category, file_path: path, file_name: originalName,
      content_type: file.type, size_bytes: file.size, uploaded_by: context.userId,
    }).select("id").single();
    if (error) {
      await context.supabase.storage.from("flyers").remove([path]);
      throw new Error(error.message);
    }
    return { id: row.id, described: Boolean(description) };
  });

/**
 * Edits a photo's category, description or tags. The asset table only allows insert and
 * delete, so the record is replaced (same file) rather than updated in place.
 */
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
    const { data: row, error } = await context.supabase.from("asset_library").select("*").eq("id", data.id).single();
    if (error || !row || !row.category.startsWith(PHOTO_CATEGORY_PREFIX)) throw new Error("Photo not found.");
    const meta = decodePhotoMeta(row.title);
    const { error: insertError } = await context.supabase.from("asset_library").insert({
      title: encodePhotoMeta({ d: data.description ?? meta.d, t: data.tags ?? meta.t, w: meta.w, h: meta.h }),
      category: PHOTO_CATEGORY_PREFIX + (data.category ?? row.category.slice(PHOTO_CATEGORY_PREFIX.length)),
      file_path: row.file_path, file_name: row.file_name, content_type: row.content_type,
      size_bytes: row.size_bytes, uploaded_by: context.userId, created_at: row.created_at,
    });
    if (insertError) throw new Error(insertError.message);
    const { error: deleteError } = await context.supabase.from("asset_library").delete().eq("id", data.id);
    if (deleteError) throw new Error(deleteError.message);
    return { ok: true };
  });

export const deleteLibraryPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: row, error } = await context.supabase.from("asset_library").select("file_path,category").eq("id", data.id).single();
    if (error || !row || !row.category.startsWith(PHOTO_CATEGORY_PREFIX)) throw new Error("Photo not found.");
    const { error: removeError } = await context.supabase.storage.from("flyers").remove([row.file_path]);
    if (removeError) throw new Error(removeError.message);
    const { error: deleteError } = await context.supabase.from("asset_library").delete().eq("id", data.id);
    if (deleteError) throw new Error(deleteError.message);
    return { ok: true };
  });
