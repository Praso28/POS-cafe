import { describe, expect, it } from "vitest";
import {
    canAccessPath,
    homeForRole,
    isRole,
    rolesForPath,
    safeRedirectPath,
} from "@/lib/auth/permissions";

describe("route access", () => {
    it("treats the landing page, login and QR ordering as public", () => {
        for (const path of ["/", "/login", "/order/ABC123"]) {
            expect(rolesForPath(path)).toBeNull();
            expect(canAccessPath(path, null)).toBe(true);
        }
    });

    it("keeps signed-out and role-less users out of staff areas", () => {
        for (const path of ["/admin", "/admin/products", "/pos", "/kitchen", "/reports", "/customer", "/counter"]) {
            expect(canAccessPath(path, null)).toBe(false);
            expect(canAccessPath(path, undefined)).toBe(false);
        }
    });

    it("gives each role its own areas only", () => {
        expect(canAccessPath("/admin/tables", "admin")).toBe(true);
        expect(canAccessPath("/admin/tables", "manager")).toBe(true);
        expect(canAccessPath("/admin/tables", "cashier")).toBe(false);
        expect(canAccessPath("/admin", "kitchen")).toBe(false);

        expect(canAccessPath("/pos", "cashier")).toBe(true);
        expect(canAccessPath("/pos", "kitchen")).toBe(false);
        expect(canAccessPath("/pos", "viewer")).toBe(false);

        expect(canAccessPath("/kitchen", "kitchen")).toBe(true);
        expect(canAccessPath("/kitchen", "cashier")).toBe(false);

        expect(canAccessPath("/reports", "viewer")).toBe(true);
        expect(canAccessPath("/reports", "cashier")).toBe(false);
    });

    it("matches whole path segments, not string prefixes", () => {
        expect(rolesForPath("/administrator")).toBeNull();
        expect(rolesForPath("/posters")).toBeNull();
        expect(rolesForPath("/pos/")).not.toBeNull();
    });

    it("sends every role to a page it may open", () => {
        for (const role of ["admin", "manager", "cashier", "kitchen", "viewer"] as const) {
            const home = homeForRole(role);
            expect(canAccessPath(home, role)).toBe(true);
        }
        expect(homeForRole(null)).toMatch(/^\/login/);
    });

    it("recognises only known roles", () => {
        expect(isRole("admin")).toBe(true);
        expect(isRole("superuser")).toBe(false);
        expect(isRole(undefined)).toBe(false);
        expect(isRole(1)).toBe(false);
    });
});

describe("safeRedirectPath", () => {
    it("keeps same-site paths", () => {
        expect(safeRedirectPath("/pos")).toBe("/pos");
        expect(safeRedirectPath("/admin/orders?x=1")).toBe("/admin/orders?x=1");
    });

    it("rejects anything that could leave the site", () => {
        for (const bad of [
            "https://evil.example",
            "//evil.example",
            "/\\evil.example",
            "javascript:alert(1)",
            "pos",
            "/pos\r\nSet-Cookie: x=1",
        ]) {
            expect(safeRedirectPath(bad, "/fallback")).toBe("/fallback");
        }
    });

    it("falls back on empty input", () => {
        expect(safeRedirectPath(null, "/x")).toBe("/x");
        expect(safeRedirectPath("", "/x")).toBe("/x");
    });
});
