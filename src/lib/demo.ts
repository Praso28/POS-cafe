import type { RoleType } from "@/lib/types/database";

/**
 * Public demo accounts. They exist only when the database was seeded with
 * `npm run seed:demo`, and the login page only offers them when
 * NEXT_PUBLIC_DEMO_MODE=true. Never enable demo mode on a real café.
 */
export const DEMO_PASSWORD = "cafe-demo-2026";

export const DEMO_ACCOUNTS: ReadonlyArray<{ email: string; role: RoleType; label: string }> = [
    { email: "admin@demo.cafe", role: "admin", label: "Admin" },
    { email: "manager@demo.cafe", role: "manager", label: "Manager" },
    { email: "cashier@demo.cafe", role: "cashier", label: "Cashier" },
    { email: "kitchen@demo.cafe", role: "kitchen", label: "Kitchen" },
];

export function isDemoMode(): boolean {
    return process.env.NEXT_PUBLIC_DEMO_MODE === "true";
}
