-- Migration: secure role-based access
--
-- Before this migration:
--   * the app read a user's role from user_metadata, which every user can edit
--     for themselves, so anyone could make themselves admin;
--   * policies on user_roles queried user_roles from inside its own policy;
--   * orders, payments, sessions, terminals and tokens were writable by any
--     signed-in account, including accounts with no staff role;
--   * the SECURITY DEFINER payment and order functions were executable by the
--     anonymous role, so anyone holding the public anon key could mark an
--     order as paid.
--
-- After it, user_roles is the single source of truth, every table checks the
-- caller's role, and the only thing an anonymous visitor can do is read the
-- menu, read an active QR token and place an order through place_self_order().

-- ---------------------------------------------------------------------------
-- 1. Roles
-- ---------------------------------------------------------------------------
ALTER TABLE public.user_roles DROP CONSTRAINT IF EXISTS user_roles_role_check;
ALTER TABLE public.user_roles
  ADD CONSTRAINT user_roles_role_check
  CHECK (role IN ('admin', 'manager', 'cashier', 'kitchen', 'viewer'));

-- The caller's role. SECURITY DEFINER so policies can call it without
-- recursing into user_roles' own policies.
CREATE OR REPLACE FUNCTION public.app_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.user_roles WHERE user_id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.app_has_role(VARIADIC allowed text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(public.app_role() = ANY (allowed), false)
$$;

REVOKE ALL ON FUNCTION public.app_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.app_has_role(text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.app_role() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.app_has_role(text[]) TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Drop every existing policy on the app's tables and start clean
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename IN (
        'user_roles', 'products', 'product_variants', 'floors', 'tables',
        'payment_methods', 'pos_terminals', 'pos_sessions', 'orders',
        'order_items', 'payments', 'order_tokens', 'customer_display_sessions'
      )
  LOOP
    EXECUTE format('DROP POLICY %I ON %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  END LOOP;
END $$;

ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.floors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tables ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_methods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_terminals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pos_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_display_sessions ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 3. Policies
--    staff   = any role
--    manage  = admin, manager
--    sell    = admin, manager, cashier
--    cook    = admin, manager, kitchen
-- ---------------------------------------------------------------------------

-- user_roles: read your own row; admins manage everyone's.
CREATE POLICY "read own role" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.app_has_role('admin'));
CREATE POLICY "admins insert roles" ON public.user_roles
  FOR INSERT TO authenticated WITH CHECK (public.app_has_role('admin'));
CREATE POLICY "admins update roles" ON public.user_roles
  FOR UPDATE TO authenticated
  USING (public.app_has_role('admin')) WITH CHECK (public.app_has_role('admin'));
CREATE POLICY "admins delete roles" ON public.user_roles
  FOR DELETE TO authenticated USING (public.app_has_role('admin'));

-- Catalogue and floor plan: staff read, managers write.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['products', 'product_variants', 'floors', 'payment_methods', 'pos_terminals']
  LOOP
    EXECUTE format(
      'CREATE POLICY "staff read" ON public.%I FOR SELECT TO authenticated USING (public.app_role() IS NOT NULL)', t);
    EXECUTE format(
      'CREATE POLICY "managers insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.app_has_role(''admin'', ''manager''))', t);
    EXECUTE format(
      'CREATE POLICY "managers update" ON public.%I FOR UPDATE TO authenticated USING (public.app_has_role(''admin'', ''manager'')) WITH CHECK (public.app_has_role(''admin'', ''manager''))', t);
    EXECUTE format(
      'CREATE POLICY "managers delete" ON public.%I FOR DELETE TO authenticated USING (public.app_has_role(''admin'', ''manager''))', t);
  END LOOP;
END $$;

-- The public menu for QR self-ordering: active items only, read-only.
CREATE POLICY "public read active products" ON public.products
  FOR SELECT TO anon USING (active = true);
CREATE POLICY "public read active variants" ON public.product_variants
  FOR SELECT TO anon USING (active = true);

-- Tables: managers edit the floor plan, cashiers change occupancy.
CREATE POLICY "staff read" ON public.tables
  FOR SELECT TO authenticated USING (public.app_role() IS NOT NULL);
CREATE POLICY "managers insert" ON public.tables
  FOR INSERT TO authenticated WITH CHECK (public.app_has_role('admin', 'manager'));
CREATE POLICY "sellers update" ON public.tables
  FOR UPDATE TO authenticated
  USING (public.app_has_role('admin', 'manager', 'cashier'))
  WITH CHECK (public.app_has_role('admin', 'manager', 'cashier'));
CREATE POLICY "managers delete" ON public.tables
  FOR DELETE TO authenticated USING (public.app_has_role('admin', 'manager'));

-- Shifts, payments, QR tokens, customer display: staff read, sellers write.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['pos_sessions', 'payments', 'order_tokens', 'customer_display_sessions']
  LOOP
    EXECUTE format(
      'CREATE POLICY "staff read" ON public.%I FOR SELECT TO authenticated USING (public.app_role() IS NOT NULL)', t);
    EXECUTE format(
      'CREATE POLICY "sellers insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.app_has_role(''admin'', ''manager'', ''cashier''))', t);
    EXECUTE format(
      'CREATE POLICY "sellers update" ON public.%I FOR UPDATE TO authenticated USING (public.app_has_role(''admin'', ''manager'', ''cashier'')) WITH CHECK (public.app_has_role(''admin'', ''manager'', ''cashier''))', t);
    EXECUTE format(
      'CREATE POLICY "sellers delete" ON public.%I FOR DELETE TO authenticated USING (public.app_has_role(''admin'', ''manager'', ''cashier''))', t);
  END LOOP;
END $$;

-- A customer's phone may look up the active token it was given.
CREATE POLICY "public read active tokens" ON public.order_tokens
  FOR SELECT TO anon USING (active = true AND (expires_at IS NULL OR expires_at > now()));

-- Orders and their items: sellers create and edit, the kitchen updates status
-- and marks items prepared.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['orders', 'order_items']
  LOOP
    EXECUTE format(
      'CREATE POLICY "staff read" ON public.%I FOR SELECT TO authenticated USING (public.app_role() IS NOT NULL)', t);
    EXECUTE format(
      'CREATE POLICY "sellers insert" ON public.%I FOR INSERT TO authenticated WITH CHECK (public.app_has_role(''admin'', ''manager'', ''cashier''))', t);
    EXECUTE format(
      'CREATE POLICY "sellers and kitchen update" ON public.%I FOR UPDATE TO authenticated USING (public.app_has_role(''admin'', ''manager'', ''cashier'', ''kitchen'')) WITH CHECK (public.app_has_role(''admin'', ''manager'', ''cashier'', ''kitchen''))', t);
    EXECUTE format(
      'CREATE POLICY "sellers delete" ON public.%I FOR DELETE TO authenticated USING (public.app_has_role(''admin'', ''manager'', ''cashier''))', t);
  END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- 4. Functions
-- ---------------------------------------------------------------------------

-- The order and payment RPCs run with the caller's rights so the policies
-- above apply to them, and the anonymous role can no longer call them.
ALTER FUNCTION public.create_order_atomic(uuid, uuid, text) SECURITY INVOKER;
ALTER FUNCTION public.confirm_payment_atomic(uuid, uuid) SECURITY INVOKER;
ALTER FUNCTION public.complete_order_atomic(uuid) SECURITY INVOKER;

REVOKE ALL ON FUNCTION public.create_order_atomic(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirm_payment_atomic(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_order_atomic(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.cleanup_empty_orders() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_order_atomic(uuid, uuid, text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.confirm_payment_atomic(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.complete_order_atomic(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cleanup_empty_orders() TO authenticated, service_role;

-- Bookkeeping triggers keep table occupancy and order totals in step no matter
-- which role made the change (e.g. the kitchen completing an order).
ALTER FUNCTION public.update_table_status_on_order() SECURITY DEFINER SET search_path = public;
ALTER FUNCTION public.recalculate_order_total() SECURITY DEFINER SET search_path = public;
REVOKE ALL ON FUNCTION public.update_table_status_on_order() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.recalculate_order_total() FROM PUBLIC, anon, authenticated;

-- QR self-ordering. The only write an anonymous visitor can make. Prices come
-- from the products table, never from the client.
CREATE OR REPLACE FUNCTION public.place_self_order(
  p_token text,
  p_items jsonb,
  p_order_type text DEFAULT 'dine-in',
  p_customer_name text DEFAULT NULL,
  p_customer_phone text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_token public.order_tokens%ROWTYPE;
  v_order_id uuid;
  v_item jsonb;
  v_product public.products%ROWTYPE;
  v_variant public.product_variants%ROWTYPE;
  v_qty integer;
  v_price numeric(10, 2);
  v_label text;
BEGIN
  SELECT * INTO v_token
  FROM public.order_tokens
  WHERE token = upper(trim(p_token))
    AND active = true
    AND (expires_at IS NULL OR expires_at > now());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This ordering link is invalid or has expired' USING ERRCODE = 'P0001';
  END IF;

  IF p_order_type NOT IN ('dine-in', 'takeaway', 'pickup') THEN
    RAISE EXCEPTION 'Unsupported order type' USING ERRCODE = 'P0001';
  END IF;

  IF jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'The cart is empty' USING ERRCODE = 'P0001';
  END IF;
  IF jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Too many different items in one order' USING ERRCODE = 'P0001';
  END IF;

  INSERT INTO public.orders (table_id, session_id, token_id, status, order_type, customer_name, customer_phone)
  VALUES (
    v_token.table_id,
    v_token.session_id,
    v_token.id,
    'open',
    p_order_type,
    nullif(left(trim(coalesce(p_customer_name, '')), 80), ''),
    nullif(left(trim(coalesce(p_customer_phone, '')), 20), '')
  )
  RETURNING id INTO v_order_id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty := (v_item ->> 'quantity')::integer;
    IF v_qty IS NULL OR v_qty < 1 OR v_qty > 99 THEN
      RAISE EXCEPTION 'Each quantity must be between 1 and 99' USING ERRCODE = 'P0001';
    END IF;

    SELECT * INTO v_product
    FROM public.products
    WHERE id = (v_item ->> 'product_id')::uuid AND active = true;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'An item in the cart is no longer available' USING ERRCODE = 'P0001';
    END IF;

    v_price := v_product.price;
    v_label := NULL;
    IF v_item ? 'variant_id' AND v_item ->> 'variant_id' IS NOT NULL THEN
      SELECT * INTO v_variant
      FROM public.product_variants
      WHERE id = (v_item ->> 'variant_id')::uuid
        AND product_id = v_product.id
        AND active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'An item option in the cart is no longer available' USING ERRCODE = 'P0001';
      END IF;
      v_price := v_price + coalesce(v_variant.extra_price, 0);
      v_label := v_variant.attribute_name || ': ' || v_variant.attribute_value;
    END IF;

    INSERT INTO public.order_items (order_id, product_id, quantity, unit_price, variant_id, variant_label)
    VALUES (v_order_id, v_product.id, v_qty, v_price, CASE WHEN v_label IS NULL THEN NULL ELSE v_variant.id END, v_label);
  END LOOP;

  RETURN v_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.place_self_order(text, jsonb, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.place_self_order(text, jsonb, text, text, text) TO anon, authenticated, service_role;
