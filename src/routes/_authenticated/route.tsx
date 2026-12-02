import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { applyPendingRole, roleOf } from "@/lib/roles";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    // Apply a role chosen on the sign-in page (survives Google/Microsoft redirects).
    const user = await applyPendingRole(data.user);
    return { user, role: roleOf(user) };
  },
  component: () => <Outlet />,
});
