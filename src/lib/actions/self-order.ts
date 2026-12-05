"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/lib/supabase/db";
import { validateSelfOrder, type SelfOrderInput } from "@/lib/orders/self-order";

/**
 * Places a QR self-order for an anonymous customer. The database function
 * checks the token, the items and the prices; the client only says what it
 * wants and how many.
 */
export async function placeSelfOrder(
    input: SelfOrderInput
): Promise<{ orderId?: string; error?: string }> {
    const checked = validateSelfOrder(input);
    if (!checked.ok) return { error: checked.error };

    const supabase = await getDb();
    const { data, error } = await supabase.rpc("place_self_order", {
        p_token: checked.value.token,
        p_items: checked.value.items,
        p_order_type: checked.value.orderType,
        p_customer_name: checked.value.customerName,
        p_customer_phone: checked.value.customerPhone,
    });

    if (error) {
        // Errors raised on purpose by the function are safe to show.
        return { error: error.code === "P0001" ? error.message : "Could not place the order. Please ask staff." };
    }

    revalidatePath("/pos");
    revalidatePath("/kitchen");
    return { orderId: data as string };
}
