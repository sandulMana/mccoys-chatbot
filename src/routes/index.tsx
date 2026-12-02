import { createFileRoute, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { applyPendingRole, homeFor, roleOf } from "@/lib/roles";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "McCoy's Brand Studio" },
      { name: "description", content: "Describe your promo and get an on-brand McCoy's design." },
      { property: "og:title", content: "McCoy's Brand Studio" },
      { property: "og:description", content: "Describe your promo and get an on-brand McCoy's design." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  beforeLoad: async () => {
    // OAuth returns here with tokens in the URL hash; let Supabase consume them before redirecting drops the hash.
    const { data } = await supabase.auth.getSession();
    // Send each role to its own home (applying a role picked before a Google/Microsoft redirect).
    const user = data.session?.user ? await applyPendingRole(data.session.user) : null;
    throw redirect({ to: user ? homeFor(roleOf(user)) : "/studio" });
  },
});
