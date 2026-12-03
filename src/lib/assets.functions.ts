import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const ASSET_CATEGORIES = ["Logos & Branding", "Print", "Digital", "Other"] as const;
export const ASSET_MAX_BYTES = 25 * 1024 * 1024;

const FILE_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  pdf: "application/pdf",
  psd: "image/vnd.adobe.photoshop",
};
export const ASSET_ACCEPT = Object.keys(FILE_TYPES)
  .map((ext) => `.${ext}`)
  .join(",");

/** Shared Asset Library: every signed-in store manager sees the same list. */
export const listAssets = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("asset_library")
      .select("*")
      // Photo Library photos share this table (category "photo:…"); they aren't assets.
      .not("category", "like", "photo:%")
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return Promise.all(
      (data ?? []).map(async (row) => {
        // Preview images inline; PDFs/PSDs show a file icon instead.
        const isImage =
          row.content_type.startsWith("image/") && row.content_type !== "image/vnd.adobe.photoshop";
        const { data: preview } = isImage
          ? await context.supabase.storage.from("flyers").createSignedUrl(row.file_path, 3600)
          : { data: null };
        return { ...row, previewUrl: preview?.signedUrl ?? null };
      }),
    );
  });

/** Short-lived link that makes the browser download the file with its original name. */
export const getAssetDownloadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: row, error } = await context.supabase
      .from("asset_library")
      .select("file_path,file_name")
      .eq("id", data.id)
      .single();
    if (error || !row) throw new Error("Asset not found.");
    const { data: link, error: linkError } = await context.supabase.storage
      .from("flyers")
      .createSignedUrl(row.file_path, 300, { download: row.file_name });
    if (linkError || !link) throw new Error(linkError?.message ?? "Download failed.");
    return { url: link.signedUrl };
  });

// TODO(roles): only the marketing team should add or remove assets. Until roles exist, any
// signed-in user can; the same TODO is on the database rules in 0005_asset_library.sql.
export const uploadAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: FormData) => {
    if (!(input instanceof FormData)) throw new Error("Choose a file to upload.");
    return input;
  })
  .handler(async ({ context, data }) => {
    const title = z.string().trim().min(1, "Add a title.").max(120).parse(data.get("title"));
    const category = z.enum(ASSET_CATEGORIES).catch("Other").parse(data.get("category"));
    const file = data.get("file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a file to upload.");
    if (file.size > ASSET_MAX_BYTES) throw new Error("Files must be 25 MB or smaller.");
    const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
    const contentType = FILE_TYPES[ext];
    if (!contentType) throw new Error("Upload a PNG, JPG, PDF or PSD file.");
    const path = `library/${crypto.randomUUID()}.${ext}`;
    const { error: uploadError } = await context.supabase.storage
      .from("flyers")
      .upload(path, file, { contentType });
    if (uploadError) throw new Error(uploadError.message);
    const { error } = await context.supabase.from("asset_library").insert({
      title,
      category,
      file_path: path,
      file_name: file.name,
      content_type: contentType,
      size_bytes: file.size,
      uploaded_by: context.userId,
    });
    if (error) {
      await context.supabase.storage.from("flyers").remove([path]);
      throw new Error(error.message);
    }
    return { ok: true };
  });

export const deleteAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { id: string }) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ context, data }) => {
    const { data: row, error } = await context.supabase
      .from("asset_library")
      .select("file_path")
      .eq("id", data.id)
      .single();
    if (error || !row) throw new Error("Asset not found.");
    // Remove the file first so a failure leaves the listing in place and can be retried.
    const { error: removeError } = await context.supabase.storage
      .from("flyers")
      .remove([row.file_path]);
    if (removeError) throw new Error(removeError.message);
    const { error: deleteError } = await context.supabase
      .from("asset_library")
      .delete()
      .eq("id", data.id);
    if (deleteError) throw new Error(deleteError.message);
    return { ok: true };
  });
