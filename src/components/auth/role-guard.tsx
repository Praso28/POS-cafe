"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getMyRole } from "@/lib/actions/roles";
import { signOut } from "@/lib/actions/auth";
import type { RoleType } from "@/lib/types/database";

interface RoleGuardProps {
    children: React.ReactNode;
    requiredRoles: readonly RoleType[];
    fallback?: React.ReactNode;
}

/**
 * UI-level guard. The real checks live in middleware (routes), server actions
 * and database RLS; this only avoids flashing a page the user can't use.
 */
export function RoleGuard({ children, requiredRoles, fallback }: RoleGuardProps) {
    const [role, setRole] = useState<RoleType | null | undefined>(undefined);
    const rolesKey = requiredRoles.join(",");

    useEffect(() => {
        let cancelled = false;
        getMyRole()
            .then((r) => !cancelled && setRole(r))
            .catch(() => !cancelled && setRole(null));
        return () => {
            cancelled = true;
        };
    }, [rolesKey]);

    if (role === undefined) {
        return (
            <div className="min-h-screen flex items-center justify-center">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
            </div>
        );
    }

    if (role && requiredRoles.includes(role)) {
        return <>{children}</>;
    }

    if (fallback) return <>{fallback}</>;

    return (
        <div className="min-h-screen flex items-center justify-center bg-gray-100">
            <div className="bg-white p-8 rounded-xl shadow-xl text-center max-w-md w-full mx-4">
                <div className="text-6xl mb-4">🚫</div>
                <h1 className="text-2xl font-bold text-gray-900 mb-2">Access Restricted</h1>
                <p className="text-gray-600 mb-6">
                    {role ? (
                        <>
                            Your role is <span className="font-semibold capitalize">{role}</span>. This page
                            needs: {requiredRoles.join(" or ")}.
                        </>
                    ) : (
                        "Your account has no staff role yet. Ask an admin to assign one."
                    )}
                </p>
                <div className="flex gap-2">
                    <Link
                        href="/"
                        className="flex-1 py-2 px-4 bg-gray-100 text-gray-700 hover:bg-gray-200 font-medium rounded-lg transition"
                    >
                        Home
                    </Link>
                    <form action={signOut} className="flex-1">
                        <button
                            type="submit"
                            className="w-full py-2 px-4 border border-gray-300 text-gray-600 hover:bg-gray-50 font-medium rounded-lg transition"
                        >
                            Sign Out
                        </button>
                    </form>
                </div>
            </div>
        </div>
    );
}

/** The signed-in user's role for conditional UI. */
export function useUserRole() {
    const [role, setRole] = useState<RoleType | null>(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        getMyRole()
            .then(setRole)
            .finally(() => setLoading(false));
    }, []);

    return { role, loading };
}
