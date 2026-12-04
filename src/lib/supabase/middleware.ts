import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { canAccessPath, homeForRole, isRole, rolesForPath } from "@/lib/auth/permissions";
import type { RoleType } from "@/lib/types/database";

export async function updateSession(request: NextRequest) {
    let response = NextResponse.next({ request });

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                get(name: string) {
                    return request.cookies.get(name)?.value;
                },
                set(name: string, value: string, options: CookieOptions) {
                    request.cookies.set({ name, value, ...options });
                    response = NextResponse.next({ request });
                    response.cookies.set({ name, value, ...options });
                },
                remove(name: string, options: CookieOptions) {
                    request.cookies.set({ name, value: "", ...options });
                    response = NextResponse.next({ request });
                    response.cookies.set({ name, value: "", ...options });
                },
            },
        }
    );

    // Refreshes the session cookie when needed. Must run on every request.
    const { data: { user } } = await supabase.auth.getUser();

    const pathname = request.nextUrl.pathname;
    const allowedRoles = rolesForPath(pathname);

    if (allowedRoles) {
        if (!user) {
            const loginUrl = new URL("/login", request.url);
            loginUrl.searchParams.set("redirectTo", pathname);
            return NextResponse.redirect(loginUrl);
        }

        const role = await readRole(supabase, user.id);
        if (!canAccessPath(pathname, role)) {
            return NextResponse.redirect(new URL(homeForRole(role), request.url));
        }
    }

    if (pathname === "/login" && user && !request.nextUrl.searchParams.has("error")) {
        const role = await readRole(supabase, user.id);
        if (role) return NextResponse.redirect(new URL(homeForRole(role), request.url));
    }

    return response;
}

async function readRole(
    supabase: ReturnType<typeof createServerClient>,
    userId: string
): Promise<RoleType | null> {
    const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", userId)
        .maybeSingle();
    const role = (data as { role?: unknown } | null)?.role;
    return isRole(role) ? role : null;
}
