import { describe, expect, it } from "vitest";
import { MAX_LINES, MAX_QTY, validateSelfOrder } from "@/lib/orders/self-order";

const P1 = "11111111-1111-4111-8111-111111111111";
const P2 = "22222222-2222-4222-8222-222222222222";
const V1 = "33333333-3333-4333-8333-333333333333";

function input(overrides: Partial<Parameters<typeof validateSelfOrder>[0]> = {}) {
    return {
        token: "abc234",
        orderType: "dine-in",
        items: [{ productId: P1, quantity: 2 }],
        ...overrides,
    };
}

describe("validateSelfOrder", () => {
    it("normalises a valid order", () => {
        const res = validateSelfOrder(input({ customerName: "  Asha  ", customerPhone: "" }));
        expect(res).toEqual({
            ok: true,
            value: {
                token: "ABC234",
                orderType: "dine-in",
                customerName: "Asha",
                customerPhone: null,
                items: [{ product_id: P1, quantity: 2, variant_id: null }],
            },
        });
    });

    it("merges repeated lines for the same product and option", () => {
        const res = validateSelfOrder(
            input({
                items: [
                    { productId: P1, quantity: 1 },
                    { productId: P2, quantity: 1, variantId: V1 },
                    { productId: P1, quantity: 3 },
                ],
            })
        );
        expect(res.ok && res.value.items).toEqual([
            { product_id: P1, quantity: 4, variant_id: null },
            { product_id: P2, quantity: 1, variant_id: V1 },
        ]);
    });

    it("never sends a client price to the database", () => {
        const res = validateSelfOrder(
            input({ items: [{ productId: P1, quantity: 1, price: 0.01 } as never] })
        );
        expect(res.ok && JSON.stringify(res.value)).not.toContain("0.01");
    });

    it.each([
        ["an empty cart", { items: [] }],
        ["a bad token", { token: "../../etc" }],
        ["an unknown order type", { orderType: "delivery" }],
        ["a non-uuid product", { items: [{ productId: "1; drop table", quantity: 1 }] }],
        ["a zero quantity", { items: [{ productId: P1, quantity: 0 }] }],
        ["a fractional quantity", { items: [{ productId: P1, quantity: 1.5 }] }],
        ["a huge quantity", { items: [{ productId: P1, quantity: MAX_QTY + 1 }] }],
        [
            "merged lines over the limit",
            { items: [{ productId: P1, quantity: MAX_QTY }, { productId: P1, quantity: 1 }] },
        ],
    ])("rejects %s", (_label, overrides) => {
        expect(validateSelfOrder(input(overrides as never)).ok).toBe(false);
    });

    it("caps the number of distinct lines", () => {
        const items = Array.from({ length: MAX_LINES + 1 }, (_, i) => ({
            productId: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
            quantity: 1,
        }));
        expect(validateSelfOrder(input({ items })).ok).toBe(false);
    });

    it("trims long names and phone numbers", () => {
        const res = validateSelfOrder(input({ customerName: "x".repeat(200), customerPhone: "9".repeat(40) }));
        expect(res.ok && res.value.customerName?.length).toBe(80);
        expect(res.ok && res.value.customerPhone?.length).toBe(20);
    });
});
