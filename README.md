# Café POS System

![Next.js](https://img.shields.io/badge/Next.js_15-000000?logo=nextdotjs&logoColor=white) ![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white) ![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white) ![Tailwind](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white) ![License](https://img.shields.io/badge/License-Apache_2.0-blue) [![CI](https://github.com/Praso28/POS-cafe/actions/workflows/ci.yml/badge.svg)](https://github.com/Praso28/POS-cafe/actions/workflows/ci.yml)

A full-stack, cloud-native Point of Sale, Kitchen Display, and Self-Ordering platform for cafés built with Next.js 15, TypeScript, Tailwind CSS, and Supabase.

**Live demo:** [pos-cafe-psi.vercel.app](https://pos-cafe-psi.vercel.app) (sign in with one of the demo staff buttons on the login page).

| POS terminal | Admin dashboard | QR self-ordering |
|---|---|---|
| ![POS table matrix](docs/screenshots/pos.png) | ![Admin analytics dashboard](docs/screenshots/admin-dashboard.png) | ![Customer self-order menu on a phone](docs/screenshots/self-order.png) |


## How an order flows

```mermaid
flowchart LR
    Q[Customer scans table QR<br/>/order/token] --> O[(Supabase orders)]
    C[Cashier POS terminal<br/>/pos] --> O
    O -->|Realtime| K[Kitchen display<br/>/kitchen]
    K -->|To Cook, Preparing, Completed| O
    O -->|Realtime| S[Customer status screen<br/>/customer]
    C --> P[Payment<br/>cash, card, UPI QR]
    P --> O
    O --> R[Reports and analytics<br/>/reports, /admin]
```

## Key Features

- **Role-Based Access Control (RBAC)** — 5 staff roles (`admin`, `manager`, `cashier`, `kitchen`, `viewer`) stored in the database and enforced three times: route middleware, server actions and Postgres row-level security.
- **POS Terminal (`/pos`)** — Shift session management, multi-floor table matrix, categorized product catalog with variants, and order type support (Dine-In, Takeaway, Pickup, Delivery).
- **Real-Time Kitchen Display (`/kitchen`)** — Live WebSocket order stream with item-level preparation tracking and status transitions (`To Cook` → `Preparing` → `Completed`).
- **QR Self-Ordering (`/order/[token]`)** — Table-linked, expirable QR tokens allowing customers to browse the menu and place orders directly from their phones.
- **Customer & Counter Displays (`/customer`, `/counter`)** — Real-time secondary screens for order status and UPI payment QR codes.
- **Multiple Payment Methods** — Cash, Card/Digital, and dynamic UPI QR code checkout backed by atomic database transactions.
- **Admin Panel & Analytics (`/admin`, `/reports`)** — Interactive Recharts dashboards (hourly sales, top products, table utilization), product/variant/floor/table management, and PDF/Excel report exports.

## Tech Stack

- **Framework:** Next.js 15 (App Router, Server Actions, TypeScript)
- **Styling:** Tailwind CSS, Radix UI / shadcn/ui
- **Backend & Database:** Supabase (PostgreSQL, Row-Level Security, Auth, Realtime)
- **Analytics & Export:** Recharts, jsPDF, SheetJS (`xlsx`)
- **QR Codes:** `qrcode.react`, `react-qr-code`

## Project Structure

```text
├── src/
│   ├── app/
│   │   ├── admin/          # Dashboard, products, floors, tables, orders, payments, tokens
│   │   ├── counter/        # Counter secondary display
│   │   ├── customer/       # Customer order status display
│   │   ├── kitchen/        # Real-time Kitchen Display System (KDS)
│   │   ├── login/          # Staff sign-in and demo logins
│   │   ├── order/[token]/  # QR self-ordering storefront
│   │   ├── pos/            # Main cashier POS terminal
│   │   └── reports/        # Filterable sales reports & PDF/Excel export
│   ├── components/         # Auth guards, payment modals, variant manager, UI primitives
│   ├── hooks/              # Supabase Realtime hooks & toast state
│   └── lib/
│       ├── actions/        # Next.js Server Actions
│       ├── supabase/       # Server, client, and middleware Supabase helpers
│       ├── types/          # Database & enum TypeScript definitions
│       ├── auth/           # Role rules shared by middleware, actions and UI
│       ├── orders/         # Self-order validation
│       └── utils/          # Export & formatting utilities
├── scripts/seed-demo.mjs  # Creates the demo staff accounts
├── tests/                  # Unit tests and database integration tests
└── supabase/
    ├── config.jsonc        # Local Supabase stack settings (sign-up disabled)
    ├── migrations/         # Ordered SQL migrations: schema, RLS, atomic ops, indexes
    └── seed.sql            # Sample menu items, floors, and tables
```

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Run Supabase locally (recommended for development)

Needs Docker. This applies every migration in `supabase/migrations/` and the sample menu in `supabase/seed.sql`:

```bash
npx supabase start
npx supabase status   # prints the local API URL, anon key and service-role key
```

Or use a hosted project: create one at [supabase.com](https://supabase.com), then link and push the migrations:

```bash
npx supabase link --project-ref <your-project-ref>
npx supabase db push --include-seed
```

In the hosted dashboard, turn off **Authentication → Sign In / Providers → Allow new users to sign up**. Staff accounts are created by an admin, never by public sign-up.

### 3. Configure environment variables

```bash
cp .env.example .env.local
```

| Variable | Where it is used | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Browser and server | Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser and server | Publishable (anon) key. Safe to expose; RLS protects the data |
| `NEXT_PUBLIC_APP_URL` | Server actions | The deployed origin, e.g. `https://pos-cafe-psi.vercel.app` |
| `NEXT_PUBLIC_DEMO_MODE` | Login page | `true` shows one-click demo staff logins. Leave unset for a real café |
| `SUPABASE_SERVICE_ROLE_KEY` | `npm run seed:demo` only | Bypasses RLS. Never put it in the app's hosting env or a `NEXT_PUBLIC_` variable |

### 4. Create staff accounts

For a demo, create one account per role (`admin@demo.cafe`, `manager@`, `cashier@`, `kitchen@`, all with password `cafe-demo-2026`). Running it again resets their passwords and roles:

```bash
SUPABASE_URL=<url> SUPABASE_SERVICE_ROLE_KEY=<service-role-key> npm run seed:demo
```

For real staff, invite the user in **Authentication → Users**, then give them a role in the SQL editor:

```sql
insert into public.user_roles (user_id, role) values ('<auth user id>', 'cashier');
```

### 5. Run the application

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Security model

- **Roles live in `public.user_roles`**, which only admins can write. Roles are never read from `user_metadata`, because Supabase lets every user edit their own metadata.
- **Every table has row-level security** tied to the caller's role (`supabase/migrations/20261204000000_secure_rbac.sql`). An account with no role can read and write nothing.
- **Anonymous visitors** can only read active menu items, look up an active QR token, and place an order through `place_self_order()`, which checks the token and prices every item from the database.
- **Server actions** check the role before writing, so a refused action returns a clear error instead of silently doing nothing.

## Testing

```bash
npm run lint          # ESLint (next/core-web-vitals + TypeScript)
npm run typecheck     # tsc --noEmit
npm test              # unit tests: route access, redirects, self-order validation
npm run test:integration   # database tests against a running local Supabase
```

The integration tests need the local stack's keys:

```bash
export SUPABASE_URL=http://127.0.0.1:54321
export SUPABASE_ANON_KEY=<anon key from supabase status>
export SUPABASE_SERVICE_ROLE_KEY=<service_role key from supabase status>
npm run test:integration
```

They cover role escalation attempts, per-role table access, atomic order creation, order totals, payment confirmation, and QR self-ordering with server-side pricing. [CI](.github/workflows/ci.yml) runs all of the above, plus a production build, on every push and pull request.

## Deploying

1. Push the migrations to a hosted Supabase project (step 2) and seed staff accounts (step 4).
2. Import the repo into [Vercel](https://vercel.com/new). Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL` and, for a public demo, `NEXT_PUBLIC_DEMO_MODE=true`.
3. In Supabase **Authentication → URL Configuration**, set the Site URL to the Vercel URL.

## Application Routes

| Route | Access | Description |
|---|---|---|
| `/` | Public | Landing page (signed-in staff are sent to their role's home page) |
| `/login` | Public | Staff sign-in (plus demo logins when `NEXT_PUBLIC_DEMO_MODE=true`) |
| `/pos` | Admin / Manager / Cashier | Main POS terminal & table matrix |
| `/kitchen` | Admin / Manager / Kitchen | Real-time Kitchen Display System |
| `/admin` | Admin / Manager | Analytics dashboard & management sidebar |
| `/admin/products` | Admin / Manager | Menu catalog & product variants |
| `/admin/floors` | Admin / Manager | Floor plan management |
| `/admin/tables` | Admin / Manager | Table configuration & seating |
| `/admin/orders` | Admin / Manager | Order history & status management |
| `/admin/payments` | Admin / Manager | Payment method & UPI configuration |
| `/admin/tokens` | Admin / Manager | Self-ordering QR token management |
| `/reports` | Admin / Manager / Viewer | Sales reports with PDF & Excel export |
| `/customer` | Admin / Manager / Cashier | Customer-facing order status screen (signed in once on the café device) |
| `/counter` | Admin / Manager / Cashier | Counter terminal display |
| `/order/[token]` | Public (Token) | Customer QR self-ordering page |

---

Originally built for the Odoo hackathon.
