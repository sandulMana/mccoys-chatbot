import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Download, FileText, FolderOpen, Loader2, Search, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ASSET_ACCEPT,
  ASSET_CATEGORIES,
  deleteAsset,
  getAssetDownloadUrl,
  listAssets,
  uploadAsset,
} from "@/lib/assets.functions";

type Asset = Awaited<ReturnType<typeof listAssets>>[number];

function formatSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/**
 * Shared marketing materials. Store managers browse and download; with `manage`, the
 * marketing team can also upload and delete. Everyone reads the same list.
 */
export function AssetLibrary({ manage = false }: { manage?: boolean }) {
  const listFn = useServerFn(listAssets);
  const downloadFn = useServerFn(getAssetDownloadUrl);
  const uploadFn = useServerFn(uploadAsset);
  const deleteFn = useServerFn(deleteAsset);
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["asset-library"],
    queryFn: () => listFn(),
    refetchInterval: 60000,
  });
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Asset | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["asset-library"] });
  const upload = useMutation({
    mutationFn: (form: FormData) => uploadFn({ data: form }),
    onSuccess: () => {
      toast.success("Asset added to the library.");
      setUploadOpen(false);
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Upload failed."),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteFn({ data: { id } }),
    onSuccess: () => {
      toast.success("Asset deleted.");
      setToDelete(null);
      refresh();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Delete failed."),
  });

  async function download(asset: Asset) {
    setBusyId(asset.id);
    try {
      const { url } = await downloadFn({ data: { id: asset.id } });
      const a = document.createElement("a");
      a.href = url;
      a.download = asset.file_name;
      a.click();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Download failed.");
    } finally {
      setBusyId(null);
    }
  }

  const assets = (data ?? []).filter(
    (a) =>
      (category === "All" || a.category === category) &&
      a.title.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <section className="min-w-0 flex-1 overflow-y-auto px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-3 text-3xl text-primary">
            <FolderOpen /> Asset library
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {manage
              ? "Shared materials every store manager can download. Changes show up for all stores right away."
              : "Approved McCoy’s marketing materials for every store. Download and use them anytime."}
          </p>
        </div>
        {manage && (
          <Button onClick={() => setUploadOpen(true)}>
            <Upload /> Upload asset
          </Button>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search assets"
            className="pl-9"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="h-9 rounded-md border bg-card px-3 text-sm"
          aria-label="Category"
        >
          {["All", ...ASSET_CATEGORIES].map((c) => (
            <option key={c} value={c}>
              {c === "All" ? "All categories" : c}
            </option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <div className="grid min-h-48 place-items-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      ) : error ? (
        <p className="mt-6 text-destructive">{error.message}</p>
      ) : !assets.length ? (
        <p className="mt-10 text-center text-muted-foreground">
          {data?.length
            ? "No assets match your search."
            : manage
              ? "The library is empty. Upload the first asset for your stores."
              : "No shared materials yet. Check back soon."}
        </p>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {assets.map((asset) => (
            <article key={asset.id} className="overflow-hidden rounded-lg border bg-card">
              <div className="flex h-52 items-center justify-center bg-muted p-2">
                {asset.previewUrl ? (
                  <img
                    src={asset.previewUrl}
                    alt={asset.title}
                    className="h-full max-w-full object-contain"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-2 text-muted-foreground">
                    <FileText className="size-10" />
                    <span className="text-xs font-semibold uppercase">
                      {asset.file_name.split(".").pop()}
                    </span>
                  </div>
                )}
              </div>
              <div className="space-y-2 p-3">
                <p className="truncate text-sm font-semibold" title={asset.title}>
                  {asset.title}
                </p>
                <p className="text-xs text-muted-foreground">
                  {asset.category} · {asset.file_name.split(".").pop()?.toUpperCase()} ·{" "}
                  {formatSize(asset.size_bytes)}
                </p>
                <div className={manage ? "grid grid-cols-[1fr_auto] gap-2" : ""}>
                  <Button
                    size="sm"
                    className="w-full"
                    disabled={busyId !== null}
                    onClick={() => download(asset)}
                  >
                    {busyId === asset.id ? <Loader2 className="animate-spin" /> : <Download />}{" "}
                    Download
                  </Button>
                  {manage && (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Delete ${asset.title}`}
                      onClick={() => setToDelete(asset)}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {manage && (
        <Dialog open={uploadOpen} onOpenChange={(open) => !upload.isPending && setUploadOpen(open)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="text-2xl text-primary">Upload asset</DialogTitle>
            </DialogHeader>
            <form
              id="asset-upload"
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                upload.mutate(new FormData(e.currentTarget));
              }}
            >
              <div className="space-y-2">
                <Label htmlFor="asset-title">Title</Label>
                <Input
                  id="asset-title"
                  name="title"
                  required
                  maxLength={120}
                  placeholder="e.g. Spring Sale Window Poster"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="asset-category">Category</Label>
                <select
                  id="asset-category"
                  name="category"
                  defaultValue="Other"
                  className="h-9 w-full rounded-md border bg-card px-3 text-sm"
                >
                  {ASSET_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="asset-file">File</Label>
                <Input id="asset-file" name="file" type="file" required accept={ASSET_ACCEPT} />
                <p className="text-xs text-muted-foreground">PNG, JPG, PDF or PSD, up to 25 MB.</p>
              </div>
            </form>
            <DialogFooter>
              <Button
                variant="outline"
                disabled={upload.isPending}
                onClick={() => setUploadOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" form="asset-upload" disabled={upload.isPending}>
                {upload.isPending && <Loader2 className="animate-spin" />} Upload
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {manage && (
        <Dialog
          open={toDelete !== null}
          onOpenChange={(open) => !open && !remove.isPending && setToDelete(null)}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="text-2xl text-primary">Delete asset?</DialogTitle>
            </DialogHeader>
            <p className="text-sm">
              “{toDelete?.title}” will be removed from every store manager’s library. This can’t be
              undone.
            </p>
            <DialogFooter>
              <Button
                variant="outline"
                disabled={remove.isPending}
                onClick={() => setToDelete(null)}
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={remove.isPending}
                onClick={() => toDelete && remove.mutate(toDelete.id)}
              >
                {remove.isPending && <Loader2 className="animate-spin" />} Delete
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
