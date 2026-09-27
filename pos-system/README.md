# POS System

A point-of-sale system with three parts:

```
pos-system/
├── server/         Go + Gin API, PostgreSQL (source of truth for everything)
├── pos-terminal/   React + Vite + TypeScript, packaged as a Tauri desktop app
│                   → this is the MANAGER POINT (checkout / cashier screen)
└── admin-panel/    Next.js
                    → this is the ADMIN POINT (products, staff, reports)
```

Both frontends talk to the same Go API. Role checks (`admin` vs `manager`)
happen server-side in `server/internal/routes/routes.go`, so the manager
point simply doesn't have access to admin-only endpoints even if someone
tried to call them directly.

## How the pieces fit together

- **server** owns Postgres, auth (JWT), the product catalog, and the sales
  ledger. Every checkout is one DB transaction: it re-prices from the current
  product price (never trusts the client), locks and decrements stock, and
  writes a `stock_movements` row for the audit trail.
- **pos-terminal** is what a manager/cashier runs at the till. It's a normal
  Vite React app compiled into a native desktop app via Tauri, so it can run
  full-screen on a terminal PC without a browser chrome.
- **admin-panel** is what the business owner/admin uses from a laptop or
  browser: manage products & categories, create manager accounts, view sales
  reports, and void sales.
- Purchase orders can include catalog products or manual description-only
  lines. Receiving updates inventory only for catalog-linked products.
- **Receipt printer (not built yet)**: `sales.Create` in the server already
  generates a `receipt_no` for every sale and returns it in the response.
  The plan is a small Go service that watches for new/unprinted sales and
  sends the receipt to a physical printer. See the comment in
  `pos-terminal/src-tauri/src/main.rs` for the two integration options
  (call it over HTTP like any other API, or bundle it as a Tauri sidecar).

## Running it locally

### 1. Postgres

```bash
docker run --name pos-postgres -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=pos_db -p 5432:5432 -d postgres:16
```

### 2. Server

```bash
cd server
cp .env.example .env        # edit JWT_SECRET at least
go mod tidy
go run ./cmd/seed --email admin@example.com --password changeme123 --name "Owner"
go run ./cmd/api
```

This runs migrations automatically on startup and creates your first admin
login. The API listens on `http://localhost:8080`.

### 3. Admin panel (admin point)

```bash
cd admin-panel
npm install
npm run dev
```

Open `http://localhost:3000`, sign in with the admin account you seeded,
and create manager accounts from **Managers**.

### 4. POS terminal (manager point)

```bash
cd pos-terminal
npm install
npm run tauri dev
```

This opens the desktop app window. Sign in with a manager (or admin)
account created from the admin panel.

To build a distributable desktop binary:

```bash
npx tauri icon path/to/logo.png   # first time only, generates real icons
npm run tauri build
```

## Environment variables

| Variable                 | Where            | Purpose                                  |
|---------------------------|------------------|-------------------------------------------|
| `DATABASE_URL`            | server/.env      | Postgres connection string                |
| `JWT_SECRET`               | server/.env      | Signs auth tokens — set a real secret     |
| `PORT`                    | server/.env      | API port (default 8080)                   |
| `VITE_API_URL`             | pos-terminal     | API base URL for the Tauri build          |
| `API_URL`                  | admin-panel      | Go server URL the Next.js proxy targets   |

## Notes / next steps

- Passwords are bcrypt-hashed; tokens are JWT, 12h expiry.
- All money is stored as integer cents (`price_cents`, `total_cents`, etc.)
  to avoid floating-point rounding issues — format for display with
  `formatMoney()` in either frontend.
- Deactivating a product is a soft delete (`active=false`) so historic sales
  keep a valid reference.
- Voiding a sale restores stock and logs the reversal; it never deletes rows.
- Multi-currency isn't wired up — `formatMoney` defaults to KES; change the
  `currency` argument if needed.
