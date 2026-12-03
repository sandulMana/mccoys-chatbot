import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { FileText } from "lucide-react";
import { createDesign, submitSocialPost, uploadDesignPhoto } from "@/lib/studio.functions";
import { DeliverableForm } from "@/components/DeliverableForm";
import type { DeliverableInput } from "@/lib/deliverables";
import { BrandKit } from "@/components/BrandKit";

export const Route = createFileRoute("/_authenticated/studio/")({
  head: () => ({ meta: [
    { title: "New design · McCoy's Brand Studio" },
    { name: "description", content: "Create a new McCoy's marketing design." },
    { property: "og:title", content: "New design · McCoy's Brand Studio" },
    { property: "og:description", content: "Create a new McCoy's marketing design." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: NewDesign,
});

function NewDesign() {
  const create = useServerFn(createDesign);
  const uploadPhoto = useServerFn(uploadDesignPhoto);
  const sendSocial = useServerFn(submitSocialPost);
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function start(deliverable: DeliverableInput, photo: File | null) {
    setBusy(true);
    try {
      if (photo) {
        const form = new FormData();
        form.set("photo", photo);
        const { path } = await uploadPhoto({ data: form });
        deliverable = { ...deliverable, fields: { ...deliverable.fields, photoPath: path } };
      }
      const { id } = await create({ data: { deliverable } });
      navigate({ to: "/studio/$designId", params: { designId: id } });
    } catch (e: any) {
      toast.error(e.message);
      setBusy(false);
    }
  }

  async function social(image: File) {
    setBusy(true);
    try {
      const form = new FormData();
      form.set("image", image);
      const { id } = await sendSocial({ data: form });
      toast.success("Sent to Marketing for review.");
      navigate({ to: "/studio/$designId", params: { designId: id } });
    } catch (e: any) {
      toast.error(e.message);
      setBusy(false);
    }
  }

  return (
    <>
      <section className="flex min-w-0 flex-1 flex-col items-center overflow-y-auto px-5 py-8 lg:px-8">
        <div className="mb-7 w-full max-w-3xl"><h1 className="text-4xl text-primary">New Design</h1></div>
        <DeliverableForm busy={busy} onCreate={start} onSocial={social} />
      </section>
      <aside className="hidden w-80 shrink-0 space-y-5 overflow-y-auto border-l bg-card p-6 xl:block">
        <h2 className="text-3xl text-primary">Live preview</h2>
        <div className="grid aspect-[3/4] place-items-center rounded-xl border-2 border-dashed bg-background text-center">
          <div>
            <FileText className="mx-auto h-10 w-10 text-muted-foreground" />
            <div className="mt-3 font-semibold">Your design will appear here</div>
            <div className="text-sm text-muted-foreground">Every version is checked against the brand kit below.</div>
          </div>
        </div>
        <BrandKit />
      </aside>
    </>
  );
}
