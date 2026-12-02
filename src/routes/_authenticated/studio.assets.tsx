import { createFileRoute } from "@tanstack/react-router";
import { AssetLibrary } from "@/components/AssetLibrary";

export const Route = createFileRoute("/_authenticated/studio/assets")({
  head: () => ({
    meta: [
      { title: "Asset library · McCoy's Brand Studio" },
      { name: "description", content: "Shared McCoy's marketing materials for every store." },
    ],
  }),
  component: () => <AssetLibrary />,
});
