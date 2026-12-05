/**
 * Database security and money-flow tests. They run against a local Supabase
 * stack (`npx supabase start`) and are skipped when it isn't configured:
 *
 *   SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_ANON_KEY=... \
 *   SUPABASE_SERVICE_ROLE_KEY=... npm run test:integration
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const enabled = Boolean(url && anonKey && serviceKey);

const PASSWORD = "integration-test-pw";
const run = `${Date.now()}`;
const opts = { auth: { autoRefreshToken: false, persistSession: false } };

type Role = "admin" | "manager" | "cashier" | "kitchen" | "viewer";

describe.skipIf(!enabled)("database access rules", () => {
    let service: SupabaseClient;
    let anon: SupabaseClient;
    const users: Record<string, { id: string; client: SupabaseClient }> = {};
    let floorId: string;
    let tableId: string;
    let sessionId: string;
    let productId: string;
    let productPrice: number;
    let token: string;

    async function makeUser(name: string, role: Role | null) {
        const email = `${name}-${run}@test.local`;
        const { data, error } = await service.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
        if (error) throw error;
        if (role) {
            const { error: e } = await service.from("user_roles").insert({ user_id: data.user.id, role });
            if (e) throw e;
        }
        const client = createClient(url!, anonKey!, opts);
        const { error: signInError } = await client.auth.signInWithPassword({ email, password: PASSWORD });
        if (signInError) throw signInError;
        users[name] = { id: data.user.id, client };
        return users[name];
    }

    beforeAll(async () => {
        service = createClient(url!, serviceKey!, opts);
        anon = createClient(url!, anonKey!, opts);

        await makeUser("admin", "admin");
        await makeUser("cashier", "cashier");
        await makeUser("kitchen", "kitchen");
        await makeUser("viewer", "viewer");
        await makeUser("norole", null);

        const { data: floor } = await service.from("floors").insert({ name: `Test floor ${run}` }).select().single();
        const { data: table } = await service
            .from("tables")
            .insert({ name: `T-${run}`, seats: 2, floor_id: floor!.id })
            .select()
            .single();
        tableId = table!.id;
        floorId = floor!.id;

        const { data: product } = await service
            .from("products")
            .select("id, price")
            .eq("active", true)
            .limit(1)
            .single();
        productId = product!.id;
        productPrice = Number(product!.price);
    });

    afterAll(async () => {
        if (!enabled) return;
        // Remove everything this run created so the database stays tidy.
        const { data: orders } = await service.from("orders").select("id").eq("table_id", tableId);
        const orderIds = (orders ?? []).map((o) => o.id);
        if (orderIds.length) {
            await service.from("tables").update({ current_order_id: null }).eq("id", tableId);
            await service.from("payments").delete().in("order_id", orderIds);
            await service.from("orders").delete().in("id", orderIds);
        }
        await service.from("order_tokens").delete().eq("table_id", tableId);
        await service.from("pos_sessions").delete().eq("id", sessionId);
        await service.from("tables").delete().eq("id", tableId);
        await service.from("floors").delete().eq("id", floorId);
        for (const u of Object.values(users)) await service.auth.admin.deleteUser(u.id).catch(() => {});
    });

    describe("roles", () => {
        it("a user can't give themselves a role through user_metadata", async () => {
            const { client } = users.norole;
            await client.auth.updateUser({ data: { role: "admin" } });
            const { data } = await client.from("orders").select("id").limit(1);
            expect(data).toEqual([]);
            const { error } = await client.from("products").insert({ name: "Free coffee", price: 0, category: "x" });
            expect(error).not.toBeNull();
        });

        it("a user can't insert a role row for themselves", async () => {
            const { client, id } = users.norole;
            const { error } = await client.from("user_roles").insert({ user_id: id, role: "admin" });
            expect(error).not.toBeNull();
        });

        it("a cashier can't promote themselves", async () => {
            const { client, id } = users.cashier;
            await client.from("user_roles").update({ role: "admin" }).eq("user_id", id);
            const { data } = await service.from("user_roles").select("role").eq("user_id", id).single();
            expect(data!.role).toBe("cashier");
        });

        it("users read their own role but not other people's", async () => {
            const { data } = await users.cashier.client.from("user_roles").select("user_id, role");
            expect(data).toEqual([{ user_id: users.cashier.id, role: "cashier" }]);
        });

        it("an admin can assign roles", async () => {
            const { error } = await users.admin.client
                .from("user_roles")
                .upsert({ user_id: users.norole.id, role: "viewer" }, { onConflict: "user_id" });
            expect(error).toBeNull();
            await service.from("user_roles").delete().eq("user_id", users.norole.id);
        });
    });

    describe("catalogue", () => {
        it("cashiers can't change the menu, managers' role can", async () => {
            const { error: cashierError } = await users.cashier.client
                .from("products")
                .insert({ name: `Nope ${run}`, price: 1, category: "Test" });
            expect(cashierError).not.toBeNull();

            const { data, error } = await users.admin.client
                .from("products")
                .insert({ name: `Test item ${run}`, price: 99, category: "Test" })
                .select()
                .single();
            expect(error).toBeNull();
            await service.from("products").delete().eq("id", data!.id);
        });

        it("anonymous visitors see only active menu items", async () => {
            const { data: hidden } = await service
                .from("products")
                .insert({ name: `Hidden ${run}`, price: 5, category: "Test", active: false })
                .select()
                .single();
            const { data } = await anon.from("products").select("id, active");
            expect(data!.length).toBeGreaterThan(0);
            expect(data!.every((p) => p.active)).toBe(true);
            expect(data!.some((p) => p.id === hidden!.id)).toBe(false);
            await service.from("products").delete().eq("id", hidden!.id);
        });
    });

    describe("orders and payments", () => {
        it("a cashier opens a shift and creates an order atomically", async () => {
            const { client, id } = users.cashier;
            const { data: session, error } = await client
                .from("pos_sessions")
                .insert({ user_id: id, status: "open" })
                .select()
                .single();
            expect(error).toBeNull();
            sessionId = session!.id;

            const { data: result } = await client.rpc("create_order_atomic", {
                p_session_id: sessionId,
                p_table_id: tableId,
                p_order_type: "dine-in",
            });
            expect(result).toHaveProperty("id");

            const { data: again } = await client.rpc("create_order_atomic", {
                p_session_id: sessionId,
                p_table_id: tableId,
                p_order_type: "dine-in",
            });
            expect(again).toEqual({ error: "Table is already occupied" });
        });

        it("keeps the order total in step with its items and takes payment", async () => {
            const { client } = users.cashier;
            const { data: order } = await client
                .from("orders")
                .select("id")
                .eq("table_id", tableId)
                .eq("status", "open")
                .single();

            await client.from("order_items").insert({ order_id: order!.id, product_id: productId, quantity: 3, unit_price: productPrice });
            const { data: withTotal } = await client.from("orders").select("total").eq("id", order!.id).single();
            expect(Number(withTotal!.total)).toBeCloseTo(productPrice * 3);

            const { data: shortPay } = await client
                .from("payments")
                .insert({ order_id: order!.id, method: "cash", amount: 1, status: "pending" })
                .select()
                .single();
            const { data: rejected } = await client.rpc("confirm_payment_atomic", {
                p_payment_id: shortPay!.id,
                p_order_id: order!.id,
            });
            expect(rejected).toHaveProperty("error");

            const { data: fullPay } = await client
                .from("payments")
                .insert({ order_id: order!.id, method: "cash", amount: productPrice * 3, status: "pending" })
                .select()
                .single();
            const { data: ok } = await client.rpc("confirm_payment_atomic", {
                p_payment_id: fullPay!.id,
                p_order_id: order!.id,
            });
            expect(ok).toEqual({ success: true });

            const { data: paid } = await client.from("orders").select("status").eq("id", order!.id).single();
            expect(paid!.status).toBe("paid");
        });

        it("the kitchen can't take payments", async () => {
            const { data: order } = await service.from("orders").select("id, total").eq("table_id", tableId).limit(1).single();
            const { error } = await users.kitchen.client
                .from("payments")
                .insert({ order_id: order!.id, method: "cash", amount: order!.total, status: "pending" });
            expect(error).not.toBeNull();
        });

        it("a viewer can read but not write orders", async () => {
            const { data } = await users.viewer.client.from("orders").select("id").eq("table_id", tableId);
            expect(data!.length).toBeGreaterThan(0);
            const { error } = await users.viewer.client
                .from("orders")
                .insert({ session_id: sessionId, table_id: tableId, status: "open" });
            expect(error).not.toBeNull();
        });

        it("the anonymous role can't read orders or call payment functions", async () => {
            const { data } = await anon.from("orders").select("id");
            expect(data).toEqual([]);
            const { error } = await anon.rpc("confirm_payment_atomic", {
                p_payment_id: "00000000-0000-0000-0000-000000000000",
                p_order_id: "00000000-0000-0000-0000-000000000000",
            });
            expect(error).not.toBeNull();
        });
    });

    describe("QR self-ordering", () => {
        beforeAll(async () => {
            token = `T${run.slice(-6)}`;
            const { error } = await users.cashier.client.from("order_tokens").insert({
                token,
                table_id: tableId,
                session_id: sessionId,
                active: true,
                expires_at: new Date(Date.now() + 3600_000).toISOString(),
            });
            if (error) throw error;
        });

        it("an anonymous customer places an order priced by the database", async () => {
            const { data: orderId, error } = await anon.rpc("place_self_order", {
                p_token: token.toLowerCase(),
                p_items: [{ product_id: productId, quantity: 2, unit_price: 0.01 }],
                p_order_type: "takeaway",
                p_customer_name: "Test customer",
            });
            expect(error).toBeNull();

            const { data: order } = await service
                .from("orders")
                .select("total, status, order_type, token_id, order_items(unit_price, quantity)")
                .eq("id", orderId)
                .single();
            expect(order!.status).toBe("open");
            expect(order!.order_type).toBe("takeaway");
            expect(Number(order!.total)).toBeCloseTo(productPrice * 2);
            expect(Number(order!.order_items[0].unit_price)).toBeCloseTo(productPrice);
        });

        it("rejects unknown and expired tokens", async () => {
            const { error } = await anon.rpc("place_self_order", {
                p_token: "NOPE99",
                p_items: [{ product_id: productId, quantity: 1 }],
            });
            expect(error?.message).toMatch(/invalid or has expired/);

            await service.from("order_tokens").update({ expires_at: new Date(Date.now() - 1000).toISOString() }).eq("token", token);
            const { error: expired } = await anon.rpc("place_self_order", {
                p_token: token,
                p_items: [{ product_id: productId, quantity: 1 }],
            });
            expect(expired?.message).toMatch(/invalid or has expired/);
        });

        it("rejects inactive products and bad quantities", async () => {
            await service.from("order_tokens").update({ expires_at: null }).eq("token", token);
            const { data: hidden } = await service
                .from("products")
                .insert({ name: `Off menu ${run}`, price: 1, category: "Test", active: false })
                .select()
                .single();

            const { error: inactive } = await anon.rpc("place_self_order", {
                p_token: token,
                p_items: [{ product_id: hidden!.id, quantity: 1 }],
            });
            expect(inactive?.message).toMatch(/no longer available/);

            const { error: qty } = await anon.rpc("place_self_order", {
                p_token: token,
                p_items: [{ product_id: productId, quantity: 0 }],
            });
            expect(qty?.message).toMatch(/between 1 and 99/);

            await service.from("products").delete().eq("id", hidden!.id);
        });
    });
});
