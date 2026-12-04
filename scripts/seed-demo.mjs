#!/usr/bin/env node
/**
 * Creates the public demo staff accounts and gives each its role.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run seed:demo
 *
 * Safe to run again: existing accounts get their password and role reset,
 * which is how the live demo is restored after visitors change things.
 * The service-role key bypasses RLS: keep it out of the browser, the repo
 * and any NEXT_PUBLIC_ variable.
 */
import { createClient } from "@supabase/supabase-js";

const DEMO_PASSWORD = "cafe-demo-2026";
const ACCOUNTS = [
    { email: "admin@demo.cafe", role: "admin" },
    { email: "manager@demo.cafe", role: "manager" },
    { email: "cashier@demo.cafe", role: "cashier" },
    { email: "kitchen@demo.cafe", role: "kitchen" },
];

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
    console.error("Set SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.");
    process.exit(1);
}

const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
});

async function findUserByEmail(email) {
    for (let page = 1; page < 50; page++) {
        const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
        if (error) throw error;
        const hit = data.users.find((u) => u.email?.toLowerCase() === email);
        if (hit) return hit;
        if (data.users.length < 200) return null;
    }
    return null;
}

for (const { email, role } of ACCOUNTS) {
    let user = await findUserByEmail(email);
    if (user) {
        const { error } = await admin.auth.admin.updateUserById(user.id, {
            password: DEMO_PASSWORD,
            email_confirm: true,
        });
        if (error) throw error;
    } else {
        const { data, error } = await admin.auth.admin.createUser({
            email,
            password: DEMO_PASSWORD,
            email_confirm: true,
        });
        if (error) throw error;
        user = data.user;
    }

    const { error: roleError } = await admin
        .from("user_roles")
        .upsert({ user_id: user.id, role }, { onConflict: "user_id" });
    if (roleError) throw roleError;

    console.log(`✓ ${email} (${role})`);
}

console.log(`\nDemo password for every account: ${DEMO_PASSWORD}`);
