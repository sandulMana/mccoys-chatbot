import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { PHOTO_CATEGORY_PREFIX, decodePhotoMeta } from "./photos.functions";
import { serializeDeliverable, validateDeliverable, readDeliverable, describeDeliverable, formatById, SOCIAL_UPLOAD_MESSAGE, type DeliverableInput } from "./deliverables";


async function signed(supabase: any, path: string) {
  const { data } = await supabase.storage.from("flyers").createSignedUrl(path, 60 * 60);
  return data?.signedUrl as string | undefined;
}

export const listDesigns = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("designs")
      .select("id,title,status,flagged,updated_at,design_versions(count)")
      .order("flagged", { ascending: false })
      .order("updated_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []).map((d: any) => ({
      id: d.id as string,
      title: d.title as string,
      status: d.status as string,
      flagged: d.flagged as boolean,
      updated_at: d.updated_at as string,
      versions: (d.design_versions?.[0]?.count as number) ?? 0,
    }));
  });

export const renameDesign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { designId: string; title: string }) =>
    z.object({ designId: z.string().uuid(), title: z.string().trim().min(1).max(120) }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("designs")
      .update({ title: data.title, updated_at: new Date().toISOString() })
      .eq("id", data.designId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const setDesignFlag = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { designId: string; flagged: boolean }) =>
    z.object({ designId: z.string().uuid(), flagged: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase
      .from("designs")
      .update({ flagged: data.flagged })
      .eq("id", data.designId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteDesign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { designId: string }) => z.object({ designId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { data: versions } = await supabase
      .from("design_versions").select("image_path").eq("design_id", data.designId);
    const paths = (versions ?? []).map((v: any) => v.image_path as string).filter(Boolean);
    if (paths.length) await supabase.storage.from("flyers").remove(paths);
    const { error: me } = await supabase.from("design_messages").delete().eq("design_id", data.designId);
    if (me) throw new Error(me.message);
    const { error: ve } = await supabase.from("design_versions").delete().eq("design_id", data.designId);
    if (ve) throw new Error(ve.message);
    const { error } = await supabase.from("designs").delete().eq("id", data.designId).eq("user_id", userId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const getDesign = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { id: string }) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const sb = context.supabase;
    const { data: design, error } = await sb.from("designs").select("*").eq("id", data.id).single();
    if (error || !design) throw new Error("Design not found");
    const { data: messages } = await sb
      .from("design_messages").select("*").eq("design_id", data.id).order("created_at");
    const { data: versions } = await sb
      .from("design_versions").select("*").eq("design_id", data.id).order("version_number");
    const withUrls = await Promise.all(
      (versions ?? []).map(async (v: any) => ({ ...v, url: await signed(sb, v.image_path) })),
    );
    return { design, messages: messages ?? [], versions: withUrls };
  });

export const createDesign = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { deliverable: DeliverableInput }) => ({ deliverable: validateDeliverable(d.deliverable) }))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const photoPath = data.deliverable.fields["photoPath"];
    if (typeof photoPath === "string" && !photoPath.startsWith(`${userId}/photos/`)) throw new Error("That photo could not be used. Please upload it again.");
    const { data: design, error } = await supabase
      .from("designs").insert({ user_id: userId, title: data.deliverable.headline.slice(0, 120) }).select("id").single();
    if (error) throw new Error(error.message);
    const { error: e2 } = await supabase
      .from("design_messages").insert({ design_id: design.id, user_id: userId, role: "user", content: serializeDeliverable(data.deliverable) });
    if (e2) throw new Error(e2.message);
    return { id: design.id as string };
  });

const PHOTO_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

/** Stores a manager's optional photo in their own folder and returns its path for the design request. */
export const uploadDesignPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: FormData) => { if (!(input instanceof FormData)) throw new Error("Choose a photo."); return input; })
  .handler(async ({ data, context }) => {
    const file = data.get("photo");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose a photo.");
    if (file.size > PHOTO_MAX_BYTES) throw new Error("Photos must be 10 MB or smaller.");
    const ext = PHOTO_TYPES[file.type];
    if (!ext) throw new Error("Upload a JPG, PNG or WebP photo.");
    const path = `${context.userId}/photos/${crypto.randomUUID()}.${ext}`;
    const { error } = await context.supabase.storage.from("flyers").upload(path, file, { contentType: file.type });
    if (error) throw new Error(error.message);
    return { path };
  });

export const addPrompt = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { designId: string; prompt: string }) =>
    z.object({ designId: z.string().uuid(), prompt: z.string().trim().min(1).max(2000) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { error } = await supabase
      .from("design_messages").insert({ design_id: data.designId, user_id: userId, role: "user", content: data.prompt });
    if (error) throw new Error(error.message);
    await supabase.from("designs").update({ status: "draft", updated_at: new Date().toISOString() }).eq("id", data.designId);
    return { ok: true };
  });

/** Generates the next design version from the conversation so far. */
export const generateVersion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { designId: string }) => z.object({ designId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const { planFlyer, renderFlyer } = await import("./ai.server");

    const { data: msgs, error } = await supabase
      .from("design_messages").select("role,content").eq("design_id", data.designId).order("created_at");
    if (error) throw new Error(error.message);
    if (!msgs?.length || msgs.at(-1)?.role !== "user") return { skipped: true };
    const deliverable = readDeliverable(msgs[0]?.content);
    const format = deliverable ? formatById(deliverable.formatId) : undefined;
    // Look up the SKU's product photo on mccoys.com while the AI plans the design.
    const sku = typeof deliverable?.fields["sku"] === "string" ? deliverable.fields["sku"].trim() : "";
    const productPhotoLookup = sku
      ? import("./product-photo.server").then((m) => m.fetchProductPhoto(sku))
      : Promise.resolve(null);
    // Photo Library catalog (descriptions only) for the AI to choose from. Any error (for example
    // before the library migration is applied) just means no library photos are offered.
    const { data: libraryRows } = await supabase
      .from("asset_library").select("id,category,title,file_path").like("category", `${PHOTO_CATEGORY_PREFIX}%`).limit(300);
    const library = (libraryRows ?? [])
      .map((r) => {
        const meta = decodePhotoMeta(r.title);
        return { id: r.id, category: r.category.slice(PHOTO_CATEGORY_PREFIX.length), description: meta.d, tags: meta.t, file_path: r.file_path };
      })
      .filter((r) => r.description); // the AI can only judge described photos
    const photoPathField = deliverable?.fields["photoPath"];
    const plan = await planFlyer(
      msgs.map((m: any) => ({ role: m.role, content: readDeliverable(m.content) ? describeDeliverable(readDeliverable(m.content) as DeliverableInput) : m.content })),
      format,
      library.map(({ id, category, description, tags }) => ({ id, category, description, tags })),
      typeof photoPathField === "string" && Boolean(photoPathField),
    );
    // Download the library photos the AI chose; skip any that fail to load.
    const chosen = await Promise.all(plan.library_photos.map(async (choice) => {
      const row = library.find((r) => r.id === choice.id);
      if (!row) return null;
      const { data: file } = await supabase.storage.from("flyers").download(row.file_path);
      return file ? { photo: file, use: choice.use } : null;
    }));
    const libraryPhotos = chosen.filter((c): c is NonNullable<typeof c> => c !== null);

    // Bundled into the server, so it also works in Lovable's private Preview.
    const { getLogo } = await import("./logo.server");
    const logo = getLogo();
    // Optional photo the manager uploaded with the request; kept for every later edit too.
    const photoPath = deliverable?.fields["photoPath"];
    let photo: Blob | undefined;
    if (typeof photoPath === "string" && photoPath) {
      const { data: file, error: photoError } = await supabase.storage.from("flyers").download(photoPath);
      if (photoError || !file) throw new Error("Your uploaded photo couldn't be loaded. Start a new design and upload it again.");
      photo = file;
    }
    const productPhoto = (await productPhotoLookup) ?? undefined;
    const bytes = await renderFlyer(plan.image_prompt, logo, format, photo, productPhoto, libraryPhotos);

    const { count } = await supabase
      .from("design_versions").select("id", { count: "exact", head: true }).eq("design_id", data.designId);
    const vnum = (count ?? 0) + 1;
    const path = `${userId}/${data.designId}/v${vnum}-${Date.now()}.png`;
    const up = await supabase.storage.from("flyers").upload(path, bytes, { contentType: "image/png" });
    if (up.error) throw new Error(up.error.message);

    const checks = plan.checks.map((c) => ({ ...c, passed: true }));
    const { error: ve } = await supabase.from("design_versions").insert({
      design_id: data.designId, user_id: userId, version_number: vnum, image_path: path, checks,
    });
    if (ve) throw new Error(ve.message);
    // Tell the manager once (on the first version) when their SKU had no product photo.
    if (sku && !productPhoto && vnum === 1) {
      await supabase.from("design_messages").insert({
        design_id: data.designId, user_id: userId, role: "assistant",
        content: `I couldn't find a product photo for SKU ${sku} on mccoys.com, so this design was made without it. Double-check the SKU if you expected the product photo.`,
      });
    }
    const { error: me } = await supabase.from("design_messages").insert({
      design_id: data.designId, user_id: userId, role: "assistant", content: plan.reply,
      adjustments: plan.adjustments, version_number: vnum,
    });
    if (me) throw new Error(me.message);
    await supabase.from("designs")
      .update({ title: plan.title, updated_at: new Date().toISOString() }).eq("id", data.designId);
    return { skipped: false };
  });

export const sendToMarketing = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { designId: string; neededBy: string; uses: string }) =>
    z.object({ designId: z.string().uuid(), neededBy: z.string().max(40), uses: z.string().max(200) }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, claims } = context;
    const senderEmail = (claims.email as string | undefined) ?? "";
    const meta = (claims as { user_metadata?: Record<string, unknown> }).user_metadata ?? {};
    const senderName = String(meta["full_name"] ?? meta["name"] ?? "").trim();

    const { data: design, error: de } = await supabase
      .from("designs").select("title").eq("id", data.designId).single();
    if (de || !design) throw new Error("Design not found");
    const { data: latest, error: le } = await supabase
      .from("design_versions").select("id,version_number,image_path,checks").eq("design_id", data.designId)
      .order("version_number", { ascending: false }).limit(1).maybeSingle();
    if (le) throw new Error(le.message);
    if (!latest) throw new Error("Generate a design before sending it to Marketing.");

    const file = await supabase.storage.from("flyers").download(latest.image_path);
    if (file.error) throw new Error(file.error.message);
    const pngBytes = new Uint8Array(await file.data.arrayBuffer());

    const { submitMarketingSnapshot } = await import('./marketing.server');
    await submitMarketingSnapshot(supabase, {
      designId: data.designId, versionId: latest.id, userId: context.userId, email: senderEmail, name: senderName,
      title: design.title, versionNumber: latest.version_number, png: pngBytes, checks: latest.checks,
      neededBy: data.neededBy, uses: data.uses,
    });

    const { error } = await supabase
      .from("designs")
      .update({ status: "sent", sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
      .eq("id", data.designId);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const SOCIAL_MAX_BYTES = 20 * 1024 * 1024;

/**
 * Social Media posts skip the design form: the manager uploads one finished image and it goes
 * straight to Marketing for review, as version 1 of a design that is already sent.
 */
export const submitSocialPost = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: FormData) => { if (!(input instanceof FormData)) throw new Error("Choose an image."); return input; })
  .handler(async ({ data, context }) => {
    const { supabase, userId, claims } = context;
    const file = data.get("image");
    if (!(file instanceof File) || file.size === 0) throw new Error("Choose an image.");
    if (file.size > SOCIAL_MAX_BYTES) throw new Error("Images must be 20 MB or smaller.");
    const raw = new Uint8Array(await file.arrayBuffer());
    // Marketing's downloads (PNG, PSD, PDF) are all made from a PNG, so JPGs are converted.
    let png: Uint8Array;
    if (file.type === "image/png") {
      const { decode } = await import("fast-png");
      try { decode(raw); } catch { throw new Error("That PNG could not be read. Please export it again."); }
      png = raw;
    } else if (file.type === "image/jpeg") {
      const [{ default: jpeg }, { encode }] = await Promise.all([import("jpeg-js"), import("fast-png")]);
      let img;
      try { img = jpeg.decode(raw, { useTArray: true, formatAsRGBA: false, maxMemoryUsageInMB: 512 }); }
      catch { throw new Error("That JPG could not be read. Please export it again."); }
      png = encode({ width: img.width, height: img.height, data: img.data, channels: 3, depth: 8 });
    } else throw new Error("Upload a PNG or JPG image.");

    const name = String(data.get("title") ?? "").trim() || file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
    const title = (name || "Social Media post").slice(0, 120);
    const { data: design, error } = await supabase.from("designs").insert({ user_id: userId, title }).select("id").single();
    if (error) throw new Error(error.message);
    const path = `${userId}/${design.id}/v1-${Date.now()}.png`;
    try {
      const up = await supabase.storage.from("flyers").upload(path, png, { contentType: "image/png" });
      if (up.error) throw new Error(up.error.message);
      const { data: version, error: ve } = await supabase.from("design_versions")
        .insert({ design_id: design.id, user_id: userId, version_number: 1, image_path: path, checks: [] }).select("id").single();
      if (ve) throw new Error(ve.message);
      // An assistant message, so the design page does not start generating a new version.
      const { error: me } = await supabase.from("design_messages")
        .insert({ design_id: design.id, user_id: userId, role: "assistant", content: SOCIAL_UPLOAD_MESSAGE });
      if (me) throw new Error(me.message);

      const meta = (claims as { user_metadata?: Record<string, unknown> }).user_metadata ?? {};
      const { submitMarketingSnapshot } = await import("./marketing.server");
      await submitMarketingSnapshot(supabase, {
        designId: design.id, versionId: version.id, userId, email: (claims.email as string | undefined) ?? "",
        name: String(meta["full_name"] ?? meta["name"] ?? "").trim(), title, versionNumber: 1, png, checks: [],
        neededBy: "", uses: "Social media",
      });
      const now = new Date().toISOString();
      const { error: se } = await supabase.from("designs").update({ status: "sent", sent_at: now, updated_at: now }).eq("id", design.id);
      if (se) throw new Error(se.message);
    } catch (e) {
      // Don't leave a half-made draft behind if the upload or submission failed.
      await supabase.from("design_messages").delete().eq("design_id", design.id);
      await supabase.from("design_versions").delete().eq("design_id", design.id);
      await supabase.storage.from("flyers").remove([path]);
      await supabase.from("designs").delete().eq("id", design.id);
      throw e;
    }
    return { id: design.id as string };
  });
