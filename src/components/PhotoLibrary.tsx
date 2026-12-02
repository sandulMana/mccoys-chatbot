import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Check, ImageUp, Images, Loader2, Pencil, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  PHOTO_CATEGORIES, deleteLibraryPhoto, listPhotos, updateLibraryPhoto, uploadLibraryPhoto, type PhotoCategory,
} from "@/lib/photos.functions";

type Photo = Awaited<ReturnType<typeof listPhotos>>[number];
type UploadItem = { name: string; status: "waiting" | "uploading" | "done" | "error"; message?: string | undefined };

const MAX_EDGE = 2048;

/** Shrinks a photo in the browser to at most 2048 px on its long edge (JPEG), so huge originals upload fast. */
async function shrink(file: File): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read this photo."))), "image/jpeg", 0.85));
  return { blob, width, height };
}

/**
 * Marketing's Photo Library: stock photos and McCoy's own photos the AI can choose from
 * when it designs. Each upload is shrunk in the browser and described automatically.
 */
export function PhotoLibrary() {
  const listFn = useServerFn(listPhotos);
  const uploadFn = useServerFn(uploadLibraryPhoto);
  const updateFn = useServerFn(updateLibraryPhoto);
  const deleteFn = useServerFn(deleteLibraryPhoto);
  const qc = useQueryClient();
  const { data = [], isLoading, error } = useQuery({ queryKey: ["photo-library"], queryFn: () => listFn() });
  const [tab, setTab] = useState<PhotoCategory>("stock");
  const [search, setSearch] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [editing, setEditing] = useState<Photo | null>(null);
  const [toDelete, setToDelete] = useState<Photo | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["photo-library"] });

  async function uploadFiles(list: FileList | File[]) {
    const files = [...list].filter((f) => /^image\/(jpeg|png|webp)$/.test(f.type));
    if (!files.length) { toast.error("Choose JPG, PNG or WebP photos."); return; }
    const category = tab;
    setUploads(files.map((f) => ({ name: f.name, status: "waiting" })));
    const set = (i: number, patch: Partial<UploadItem>) => setUploads((old) => old.map((u, j) => (j === i ? { ...u, ...patch } : u)));
    let next = 0;
    // Three at a time keeps big batches quick without overloading the AI describer.
    await Promise.all(Array.from({ length: Math.min(3, files.length) }, async () => {
      while (next < files.length) {
        const i = next++;
        const file = files[i]!;
        set(i, { status: "uploading" });
        try {
          const { blob, width, height } = await shrink(file);
          const form = new FormData();
          form.set("file", new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }));
          form.set("category", category);
          form.set("width", String(width));
          form.set("height", String(height));
          form.set("name", file.name);
          const result = await uploadFn({ data: form });
          set(i, { status: "done", message: result.described ? undefined : "Saved, but no description yet" });
        } catch (e) {
          set(i, { status: "error", message: e instanceof Error ? e.message : "Upload failed" });
        }
      }
    }));
    refresh();
  }

  const update = useMutation({
    mutationFn: (v: { id: string; category?: PhotoCategory; description?: string; tags?: string[] }) => updateFn({ data: v }),
    onSuccess: () => { toast.success("Photo updated."); setEditing(null); refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Update failed."),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => { toast.success("Photo deleted."); setToDelete(null); refresh(); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Delete failed."),
  });

  const q = search.toLowerCase();
  const photos = data.filter((p) => p.category === tab && `${p.description} ${p.tags.join(" ")} ${p.file_name}`.toLowerCase().includes(q));
  const counts = Object.fromEntries(PHOTO_CATEGORIES.map((c) => [c.id, data.filter((p) => p.category === c.id).length]));
  const busy = uploads.some((u) => u.status === "waiting" || u.status === "uploading");
  const done = uploads.filter((u) => u.status === "done").length;

  return <section className="flex-1 overflow-y-auto p-4 md:p-7">
    <h1 className="flex items-center gap-3 text-3xl text-primary"><Images /> Photo library</h1>
    <p className="mt-1 text-sm text-muted-foreground">Photos the AI can choose from when it designs. It picks one only when it fits, and prefers McCoy’s own photos.</p>

    <div className="mt-5 flex flex-wrap items-center gap-3">
      <div className="flex rounded-lg bg-muted p-1" role="tablist">
        {PHOTO_CATEGORIES.map((c) => (
          <button key={c.id} role="tab" aria-selected={tab === c.id} onClick={() => setTab(c.id)}
            className={`rounded-md px-4 py-1.5 text-sm font-semibold ${tab === c.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
            {c.label} <span className="opacity-70">({counts[c.id] ?? 0})</span>
          </button>
        ))}
      </div>
      <div className="relative min-w-56 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search descriptions and tags" className="pl-9" />
      </div>
    </div>

    <label
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); if (!busy) void uploadFiles(e.dataTransfer.files); }}
      className={`relative mt-5 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed px-4 py-7 text-center transition-colors ${dragging ? "border-primary bg-accent" : "border-border bg-card hover:border-primary hover:bg-accent"} ${busy ? "pointer-events-none opacity-60" : ""}`}
    >
      <ImageUp className="size-8 text-primary" />
      <span className="text-sm font-semibold">Drag photos here or click to upload to {PHOTO_CATEGORIES.find((c) => c.id === tab)!.label}</span>
      <span className="text-xs text-muted-foreground">Select as many as you like. Each is shrunk for the web and described automatically.</span>
      <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy}
        onChange={(e) => { if (e.target.files) void uploadFiles(e.target.files); e.target.value = ""; }} />
    </label>

    {uploads.length > 0 && <div className="mt-3 rounded-lg border bg-card p-3 text-sm">
      <div className="flex items-center justify-between font-semibold">
        <span>{busy ? `Uploading… ${done} of ${uploads.length}` : `Uploaded ${done} of ${uploads.length}`}</span>
        {!busy && <button onClick={() => setUploads([])} aria-label="Dismiss" className="rounded p-1 hover:bg-muted"><X className="size-4" /></button>}
      </div>
      <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs">
        {uploads.map((u, i) => <li key={i} className="flex items-center gap-2">
          {u.status === "done" ? <Check className="size-3.5 text-success" /> : u.status === "error" ? <X className="size-3.5 text-destructive" /> : <Loader2 className={`size-3.5 ${u.status === "uploading" ? "animate-spin" : "opacity-40"}`} />}
          <span className="truncate">{u.name}</span>
          {u.message && <span className={u.status === "error" ? "text-destructive" : "text-muted-foreground"}>· {u.message}</span>}
        </li>)}
      </ul>
    </div>}

    {isLoading ? <div className="grid min-h-48 place-items-center"><Loader2 className="size-6 animate-spin text-primary" /></div>
      : error ? <p className="mt-6 text-destructive">{error.message}</p>
      : !photos.length ? <p className="mt-10 text-center text-muted-foreground">{q ? "No photos match your search." : "No photos here yet. Upload some above."}</p>
      : <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">{photos.map((p) =>
        <article key={p.id} className="overflow-hidden rounded-lg border bg-card">
          <div className="aspect-[4/3] bg-muted">{p.url && <img src={p.url} alt={p.description || p.file_name} className="h-full w-full object-cover" loading="lazy" />}</div>
          <div className="space-y-2 p-3">
            <p className="line-clamp-3 text-sm">{p.description || <span className="text-muted-foreground">No description yet. Add one so the AI can use this photo.</span>}</p>
            {p.tags.length > 0 && <div className="flex flex-wrap gap-1">{p.tags.slice(0, 6).map((t) => <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-[10px]">{t}</span>)}</div>}
            <div className="grid grid-cols-[1fr_auto] gap-2 pt-1">
              <Button size="sm" variant="outline" onClick={() => setEditing(p)}><Pencil /> Edit</Button>
              <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" aria-label="Delete photo" onClick={() => setToDelete(p)}><Trash2 /></Button>
            </div>
          </div>
        </article>)}</div>}

    {editing && <EditDialog photo={editing} saving={update.isPending} onClose={() => setEditing(null)} onSave={(v) => update.mutate({ id: editing.id, ...v })} />}

    <Dialog open={toDelete !== null} onOpenChange={(open) => !open && !remove.isPending && setToDelete(null)}>
      <DialogContent>
        <DialogHeader><DialogTitle className="text-2xl text-primary">Delete this photo?</DialogTitle></DialogHeader>
        <p className="text-sm">It will be removed from the library and the AI won’t use it anymore. Designs already made with it are not affected. This can’t be undone.</p>
        <DialogFooter>
          <Button variant="outline" disabled={remove.isPending} onClick={() => setToDelete(null)}>Cancel</Button>
          <Button variant="destructive" disabled={remove.isPending} onClick={() => toDelete && remove.mutate(toDelete.id)}>{remove.isPending && <Loader2 className="animate-spin" />} Delete</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </section>;
}

function EditDialog({ photo, saving, onClose, onSave }: {
  photo: Photo; saving: boolean; onClose: () => void;
  onSave: (v: { category: PhotoCategory; description: string; tags: string[] }) => void;
}) {
  const [category, setCategory] = useState<PhotoCategory>(photo.category as PhotoCategory);
  const [description, setDescription] = useState(photo.description);
  const [tags, setTags] = useState(photo.tags.join(", "));
  return <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
    <DialogContent className="max-w-lg">
      <DialogHeader><DialogTitle className="text-2xl text-primary">Edit photo</DialogTitle></DialogHeader>
      {photo.url && <img src={photo.url} alt="" className="max-h-56 w-full rounded-md object-contain" />}
      <div className="space-y-3 text-sm">
        <div className="space-y-1"><div className="font-semibold">Category</div>
          <select value={category} onChange={(e) => setCategory(e.target.value as PhotoCategory)} className="h-9 w-full rounded-md border bg-card px-3">
            {PHOTO_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div className="space-y-1"><div className="font-semibold">Description</div>
          <Textarea rows={3} maxLength={400} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What the photo shows, e.g. McCoy's delivery truck at a ranch house" />
        </div>
        <div className="space-y-1"><div className="font-semibold">Tags <span className="font-normal text-muted-foreground">(comma separated)</span></div>
          <Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="backyard, fence, spring" />
        </div>
      </div>
      <DialogFooter>
        <Button variant="outline" disabled={saving} onClick={onClose}>Cancel</Button>
        <Button disabled={saving} onClick={() => onSave({ category, description, tags: tags.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 12) })}>
          {saving && <Loader2 className="animate-spin" />} Save
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
