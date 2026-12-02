import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

/**
 * Self-selected role chosen on the sign-in page. It only shapes navigation (which pages
 * a person sees); it is NOT a security boundary — anyone can pick either role.
 * TODO(roles): replace with roles assigned by an admin or Microsoft groups.
 */
export type Role = "manager" | "marketing";
export const ROLES: { id: Role; label: string }[] = [
  { id: "manager", label: "Store Manager" },
  { id: "marketing", label: "Marketing Team" },
];

const PENDING_ROLE_KEY = "mccoys-pending-role";

export function roleOf(user: User | null | undefined): Role {
  return user?.user_metadata?.["role"] === "marketing" ? "marketing" : "manager";
}

/** Where each role lands after signing in. */
export function homeFor(role: Role) {
  return role === "marketing" ? ("/marketing" as const) : ("/studio" as const);
}

/** Remember the chosen role across an OAuth redirect (Google/Microsoft leave the page). */
export function rememberPendingRole(role: Role) {
  try { localStorage.setItem(PENDING_ROLE_KEY, role); } catch { /* storage unavailable */ }
}

/** Saves a role picked on the sign-in page to the signed-in user's profile, if one is pending. */
export async function applyPendingRole(user: User): Promise<User> {
  let pending: string | null = null;
  try { pending = localStorage.getItem(PENDING_ROLE_KEY); localStorage.removeItem(PENDING_ROLE_KEY); } catch { /* ignore */ }
  if (pending !== "manager" && pending !== "marketing") return user;
  if (user.user_metadata?.["role"] === pending) return user;
  const { data, error } = await supabase.auth.updateUser({ data: { role: pending } });
  return error || !data.user ? user : data.user;
}
