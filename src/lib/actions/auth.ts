"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";
import { homeForRole, safeRedirectPath, canAccessPath } from "@/lib/auth/permissions";
import { getCurrentRole } from "@/lib/auth/server";

export async function signIn(formData: FormData) {
    const email = String(formData.get("email") ?? "").trim();
    const password = String(formData.get("password") ?? "");
    const requested = safeRedirectPath(formData.get("redirectTo") as string | null, "");

    if (!email || !password) {
        return { error: "Email and password are required." };
    }

    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
        return { error: error.message };
    }

    const role = await getCurrentRole();
    const target = requested && canAccessPath(requested, role) ? requested : homeForRole(role);
    redirect(target);
}

export async function signOut() {
    const supabase = await createClient();
    await supabase.auth.signOut();
    redirect("/login");
}

export async function getUser() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    return user;
}

export async function getUserWithRole() {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return null;
    return { ...user, role: await getCurrentRole() };
}
