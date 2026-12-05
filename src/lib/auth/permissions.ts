import type { RoleType } from "@/lib/types/database";

/**
 * Pure, framework-free access rules. Shared by middleware, server actions and
 * UI so that every layer agrees on who may do what. The database enforces the
 * same rules again through RLS (see supabase/migrations/*_secure_rbac.sql).
 */

export const ROLES: readonly RoleType[] = ["admin", "manager", "cashier", "kitchen", "viewer"];

export function isRole(value: unknown): value is RoleType {
    return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

/** Staff areas and the roles allowed into each. First match wins. */
export const ROUTE_ROLES: ReadonlyArray<{ prefix: string; roles: readonly RoleType[] }> = [
    { prefix: "/admin", roles: ["admin", "manager"] },
    { prefix: "/reports", roles: ["admin", "manager", "viewer"] },
    { prefix: "/kitchen", roles: ["admin", "manager", "kitchen"] },
    { prefix: "/pos", roles: ["admin", "manager", "cashier"] },
    // Second screens run on café hardware that a cashier signs in to once.
    { prefix: "/customer", roles: ["admin", "manager", "cashier"] },
    { prefix: "/counter", roles: ["admin", "manager", "cashier"] },
];

function matchesPrefix(pathname: string, prefix: string): boolean {
    return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Roles allowed on a path, or null when the path is public. */
export function rolesForPath(pathname: string): readonly RoleType[] | null {
    const rule = ROUTE_ROLES.find((r) => matchesPrefix(pathname, r.prefix));
    return rule ? rule.roles : null;
}

export function canAccessPath(pathname: string, role: RoleType | null | undefined): boolean {
    const roles = rolesForPath(pathname);
    if (!roles) return true;
    return !!role && roles.includes(role);
}

/** The page a signed-in user lands on by default. */
export function homeForRole(role: RoleType | null | undefined): string {
    switch (role) {
        case "admin":
        case "manager":
            return "/admin";
        case "cashier":
            return "/pos";
        case "kitchen":
            return "/kitchen";
        case "viewer":
            return "/reports";
        default:
            return "/login?error=no-role";
    }
}

/** Groups of roles used by server actions. */
export const CAN_MANAGE: readonly RoleType[] = ["admin", "manager"];
export const CAN_SELL: readonly RoleType[] = ["admin", "manager", "cashier"];
export const CAN_COOK: readonly RoleType[] = ["admin", "manager", "kitchen"];
export const CAN_SELL_OR_COOK: readonly RoleType[] = ["admin", "manager", "cashier", "kitchen"];
export const CAN_VIEW_REPORTS: readonly RoleType[] = ["admin", "manager", "viewer"];
export const ANY_STAFF: readonly RoleType[] = ROLES;

/**
 * Only allow same-origin relative paths as a post-login redirect target, so a
 * crafted ?redirectTo=//evil.example link can't bounce users off-site.
 */
export function safeRedirectPath(input: string | null | undefined, fallback = "/"): string {
    if (!input || typeof input !== "string") return fallback;
    if (!input.startsWith("/") || input.startsWith("//") || input.startsWith("/\\")) return fallback;
    if (/[\r\n\t]/.test(input)) return fallback;
    return input;
}
