export type SelfOrderType = "dine-in" | "takeaway" | "pickup";

export interface SelfOrderInput {
    token: string;
    orderType: string;
    customerName?: string;
    customerPhone?: string;
    items: Array<{ productId: string; quantity: number; variantId?: string | null }>;
}

export interface SelfOrderPayload {
    token: string;
    orderType: SelfOrderType;
    customerName: string | null;
    customerPhone: string | null;
    items: Array<{ product_id: string; quantity: number; variant_id: string | null }>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Z0-9]{4,16}$/;
const ORDER_TYPES: readonly SelfOrderType[] = ["dine-in", "takeaway", "pickup"];
export const MAX_LINES = 50;
export const MAX_QTY = 99;

/**
 * Shape-checks a self-order before it reaches the database, and merges
 * duplicate lines. The database repeats every check that matters for money.
 */
export function validateSelfOrder(
    input: SelfOrderInput
): { ok: true; value: SelfOrderPayload } | { ok: false; error: string } {
    const token = String(input?.token ?? "").trim().toUpperCase();
    if (!TOKEN.test(token)) return { ok: false, error: "This ordering link is invalid." };

    if (!ORDER_TYPES.includes(input.orderType as SelfOrderType)) {
        return { ok: false, error: "Unsupported order type." };
    }

    if (!Array.isArray(input.items) || input.items.length === 0) {
        return { ok: false, error: "The cart is empty." };
    }

    const merged = new Map<string, { product_id: string; quantity: number; variant_id: string | null }>();
    for (const item of input.items) {
        const productId = String(item?.productId ?? "");
        const variantId = item?.variantId ? String(item.variantId) : null;
        const quantity = Number(item?.quantity);
        if (!UUID.test(productId) || (variantId && !UUID.test(variantId))) {
            return { ok: false, error: "The cart has an unknown item." };
        }
        if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QTY) {
            return { ok: false, error: `Each quantity must be between 1 and ${MAX_QTY}.` };
        }
        const key = `${productId}:${variantId ?? ""}`;
        const existing = merged.get(key);
        const total = (existing?.quantity ?? 0) + quantity;
        if (total > MAX_QTY) return { ok: false, error: `Each quantity must be between 1 and ${MAX_QTY}.` };
        merged.set(key, { product_id: productId, quantity: total, variant_id: variantId });
    }
    if (merged.size > MAX_LINES) return { ok: false, error: "Too many different items in one order." };

    const clean = (v: string | undefined, max: number) => {
        const s = (v ?? "").trim().slice(0, max);
        return s.length ? s : null;
    };

    return {
        ok: true,
        value: {
            token,
            orderType: input.orderType as SelfOrderType,
            customerName: clean(input.customerName, 80),
            customerPhone: clean(input.customerPhone, 20),
            items: [...merged.values()],
        },
    };
}
