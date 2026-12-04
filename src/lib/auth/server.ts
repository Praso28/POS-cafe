import "server-only";

import { createClient } from "@/lib/supabase/server";
import type { RoleType } from "@/lib/types/database";
import { isRole } from "./permissions";

/**
 * The signed-in user's staff role, read from the `user_roles` table.
 *
 * Roles are never taken from `user_metadata`: Supabase lets every user edit
 * their own metadata, so a role stored there could be self-assigned.
 */
export async function getCurrentRole(): Promise<RoleType | null> {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;

    const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id)
        .maybeSingle();

    if (error || !data) return null;
    const role = (data as { role: unknown }).role;
    return isRole(role) ? role : null;
}

/**
 * Guard for server actions. Returns an error object the action can return
 * as-is when the caller lacks one of the allowed roles.
 */
export async function authorize(
    allowed: readonly RoleType[]
): Promise<{ ok: true; role: RoleType } | { ok: false; error: string }> {
    const role = await getCurrentRole();
    if (!role) return { ok: false, error: "Not signed in or no staff role assigned." };
    if (!allowed.includes(role)) {
        return { ok: false, error: `Access denied. Requires one of: ${allowed.join(", ")}.` };
    }
    return { ok: true, role };
}
