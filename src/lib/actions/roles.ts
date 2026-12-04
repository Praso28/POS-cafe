"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/supabase/db";
import { authorize, getCurrentRole } from "@/lib/auth/server";
import { isRole } from "@/lib/auth/permissions";
import type { RoleType } from "@/lib/types/database";

export interface StaffRole {
    user_id: string;
    role: RoleType;
    created_at: string;
    updated_at: string;
}

/** The signed-in user's role, or null. Safe to call from client components. */
export async function getMyRole(): Promise<RoleType | null> {
    return getCurrentRole();
}

export async function hasRole(allowed: readonly RoleType[]): Promise<boolean> {
    const role = await getCurrentRole();
    return !!role && allowed.includes(role);
}

/** Admin only: give a user a staff role (one role per user). */
export async function assignRole(userId: string, role: RoleType): Promise<{ error?: string }> {
    const auth = await authorize(["admin"]);
    if (!auth.ok) return { error: auth.error };
    if (!isRole(role)) return { error: "Unknown role." };

    const supabase = await getDb();
    const { error } = await supabase
        .from("user_roles")
        .upsert({ user_id: userId, role }, { onConflict: "user_id" });

    if (error) return { error: error.message };
    revalidatePath("/admin");
    return {};
}

/** Admin only: remove a user's staff role. */
export async function removeRole(userId: string): Promise<{ error?: string }> {
    const auth = await authorize(["admin"]);
    if (!auth.ok) return { error: auth.error };

    const supabase = await getDb();
    const { error } = await supabase.from("user_roles").delete().eq("user_id", userId);

    if (error) return { error: error.message };
    revalidatePath("/admin");
    return {};
}

/** Admin only: list every staff role. */
export async function getAllUserRoles(): Promise<StaffRole[]> {
    const auth = await authorize(["admin"]);
    if (!auth.ok) return [];

    const supabase = await getDb();
    const { data, error } = await supabase
        .from("user_roles")
        .select("user_id, role, created_at, updated_at")
        .order("created_at", { ascending: false });

    if (error) {
        console.error("Error fetching user roles:", error);
        return [];
    }
    return data || [];
}
