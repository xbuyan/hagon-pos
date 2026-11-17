# POS System

A point-of-sale system with three parts:

```
pos-system/
├── server/         Go + Gin API, SQLite (source of truth for everything)
├── pos-terminal/   React + Vite + TypeScript, packaged as a Tauri desktop app
                    → manager, cashier, and admin workflows
```

The frontend talks to the Go API. Role checks happen server-side in
`server/internal/routes/routes.go`, so hiding an action in the UI is not the
security boundary.

## How the pieces fit together

- **server** owns the SQLite database, auth (JWT), the product catalog, and the
  sales ledger. Every checkout is one serialized DB transaction: it re-prices
  from the current product price (never trusts the client), decrements stock,
  and writes a `stock_movements` row for the audit trail.
- **pos-terminal** is what a manager/cashier runs at the till. It's a normal
  Vite React app compiled into a native desktop app via Tauri, so it can run
  full-screen on a terminal PC without a browser chrome.
- Purchase orders can include products from the catalog or manually described
  lines, and a supplier can be entered inline when an LPO is created. A manually
  entered supplier and its LPO are persisted together. Receiving manual lines
  records fulfillment without changing inventory.
- **Receipt printer (not built yet)**: `sales.Create` in the server already
  generates a `receipt_no` for every sale and returns it in the response.
  The plan is a small Go service that watches for new/unprinted sales and
  sends the receipt to a physical printer. See the comment in
  `pos-terminal/src-tauri/src/main.rs` for the two integration options
  (call it over HTTP like any other API, or bundle it as a Tauri sidecar).

## Running it locally

### 1. Server

```bash
cd server
cp .env.example .env        # set a private JWT_SECRET for real deployments
go mod tidy
go run ./cmd/seed --email owner@example.com --password "YOUR_STRONG_PASSWORD" --name "Owner"
go run ./cmd/api
```

SQLite runs without a separate database service. By default, the server creates
`server/data/pos.db` and its parent directory automatically; set `SQLITE_PATH`
in `server/.env` to use a different file. The seed command and API load `.env`
from the server working directory. Migrations run automatically on startup.
This setup creates a fresh SQLite database; it does not import data from a
previous database. The seed command creates your first admin login. The API listens at
`http://localhost:8080`.

### 2. POS terminal

```bash
cd pos-terminal
cp .env.example .env        # set VITE_API_URL for your Go API
npm install
npm run dev                  # browser-based development
```

Open `http://localhost:1420` and sign in with the account created by the seed
command. Create manager accounts from **Staff & RBAC Admin** while signed in
as an admin. `VITE_API_URL` can be either the API server origin (for example
`http://localhost:8080`) or an API URL ending in `/api`.

To build a distributable desktop binary:

```bash
npx tauri icon path/to/logo.png   # first time only, generates real icons
npm run tauri build
```

Run `npm run tauri dev` instead of `npm run dev` to launch the desktop app.

### POS assistant (Gemini)

The assistant is limited to POS questions and provides read-only operational
guidance, recommendations, and anomaly triage. Configure `GEMINI_API_KEY` in
`server/.env`; `GEMINI_MODEL` defaults to `gemini-3.5-flash-lite`. The key stays
on the server. For each question, the API sends the question, recent chat
messages, store name and role, sales totals, inventory summaries, pending
requisitions, anomaly counts, and a limited list of product names/SKUs/prices/
costs/stock/sales to Gemini. It does not send customer records, staff
credentials, or password hashes. Anomaly signals include high discounts,
voids, returns, duplicate M-Pesa references, stock movement/on-hand mismatches,
and large adjustments. Signals are review prompts, not proof of fraud; opening
stock balances or incomplete movement history can explain a mismatch. Enable
the integration only if sharing these operational summaries with Google is
acceptable under your data policies. Without a key, the assistant returns a
configuration error instead of inventing an answer.

### Goods received notes

GRNs are stored by the API and scoped to the signed-in user's store. Receiving
creates the note, resolves an existing or manually entered supplier/product,
updates accepted inventory quantities, records stock movements, and writes an
audit event in one SQLite transaction. Damaged and rejected quantities are
excluded from available stock; free quantities are added. The API enforces an
idempotency key so a retried submission cannot add stock twice. The GRN screen
requires a server connection; it does not report a local-only note as synced.

### Cash register sessions

Cash-register shifts are persisted by the API per store and terminal. A cashier
opens a shift with an opening float, records cash-in, cash-out, petty-cash, or
cash-drop movements with a reason, and closes it with a counted-cash amount.
The server reports expected cash and variance; cash sales are attributed to an
open session, while card and mobile payments do not increase drawer cash.
Only one shift can be open on a terminal at a time. Sales can still be submitted
without an open shift for compatibility with existing workflows; tills are not
yet a checkout prerequisite.

Returns are recorded per item and cannot exceed the unreturned quantities.
Partial returns leave the sale active; the sale is marked refunded after every
item has been returned. Cash refunds require an open shift with sufficient
expected cash and reduce its balance. Card, M-Pesa, and other refund methods are
recorded as refund tenders; external reversals (including M-Pesa reversals) must
still be completed with the payment provider.

### Notifications

The authenticated notification center stores per-user in-app alerts, unread
counts, and read state. It supports low stock, expiry, payment, failed payment,
customer credit, supplier, purchase approval, expense approval, refund,
suspicious activity, sales target, overdue invoice, payroll, maintenance, and
employee leave categories. Existing low-stock, supplier, GRN expiry, purchase
approval, refund, and M-Pesa payment flows create alerts. Categories whose
business workflows are not yet implemented are available to those modules as
they are added. Email, SMS, WhatsApp, and push delivery are deferred; the
current release delivers in-app notifications only.

### ERP feature scope

See [server/docs/ERP_FEATURES.md](server/docs/ERP_FEATURES.md) for the full
inventory, procurement, sales, accounting, HR, manufacturing, reporting, and
cross-cutting requirements, with a snapshot of what is available versus
partial or planned. Accountants have access to the accounting and finance
surfaces. For kilogram products below 50 kg, low-stock automation records an
LPO for the assigned supplier and notifies sales, managers, admins, procurement,
and quality control to follow up. No external supplier message is sent; products
without an assigned supplier remain in the requisition workflow.

### M-Pesa STK Push

The terminal sends STK requests through the Go server; Daraja credentials are
never exposed in the frontend. Configure `MPESA_ENV`, `MPESA_CONSUMER_KEY`,
`MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, and
`MPESA_CALLBACK_URL` in `server/.env`. For sandbox testing, the callback URL
must still be reachable by Safaricom (for example, through an HTTPS tunnel).
Leave the Daraja credentials unset to disable STK Push. A receipt is created
only after the server receives a successful callback matching the requested
amount. STK Push amounts must be whole KES.

## Environment variables

| Variable                 | Where            | Purpose                                  |
|---------------------------|------------------|-------------------------------------------|
| `SQLITE_PATH`             | server/.env      | SQLite file (default `./data/pos.db`)     |
| `JWT_SECRET`               | server/.env      | Signs auth tokens — set a real secret     |
| `PORT`                    | server/.env      | API port (default 8080)                   |
| `FRONTEND_ORIGINS`         | server/.env      | Comma-separated browser/Tauri origins allowed by CORS |
| `MPESA_ENV`                | server/.env      | `sandbox` or `production`                 |
| `MPESA_CONSUMER_KEY`       | server/.env      | Daraja consumer key                       |
| `MPESA_CONSUMER_SECRET`    | server/.env      | Daraja consumer secret                    |
| `MPESA_SHORTCODE`          | server/.env      | Daraja business shortcode                 |
| `MPESA_PASSKEY`            | server/.env      | Daraja STK passkey                        |
| `MPESA_CALLBACK_URL`       | server/.env      | Public HTTPS URL ending in `/api/mpesa/callback` |
| `GEMINI_API_KEY`           | server/.env      | Server-only key for the POS assistant      |
| `GEMINI_MODEL`             | server/.env      | Gemini model (default `gemini-3.5-flash-lite`) |
| `VITE_API_URL`             | pos-terminal     | API base URL for the Tauri build          |

## Notes / next steps

- Passwords are bcrypt-hashed; tokens are JWT, 12h expiry.
- There are no default cashier/admin passwords stored in the database. The
  seed command creates or resets only the admin account whose email and
  password you explicitly provide; additional role accounts are created by an
  admin with a password chosen at creation. Database password hashes cannot
  be converted back to passwords. Replace `YOUR_STRONG_PASSWORD` in the
  example command; it is a placeholder, not an automatically created login.
- All money is stored as integer cents (`price_cents`, `total_cents`, etc.)
  to avoid floating-point rounding issues — format for display with
  `formatMoney()` in either frontend.
- Deactivating a product is a soft delete (`active=false`) so historic sales
  keep a valid reference.
- The terminal authenticates against the Go API; it no longer offers demo
  sign-in profiles or creates local-only sales, stock changes, users, or
  purchases. It can use previously synchronized data for read-only offline
  viewing, while write operations report API errors.
- After sign-in, users are routed to a role-specific landing page. Navigation
  links and direct page routes are restricted by role, and user/role management
  remains admin-only. Users can switch between dark and light themes from the
  header; the selected theme is saved on the terminal.
- The assistant launcher is fixed to the bottom-right of the application
  viewport and is separate from the navigation sidebar.
- Customer records are stored in SQLite and scoped to the signed-in user's
  store (admins can view records across stores).
- Stock updates appear in the terminal through a five-second refresh while
  the API is available.
- Voiding a sale restores stock and logs the reversal; it never deletes rows.
- Multi-currency isn't wired up — `formatMoney` defaults to KES; change the
  `currency` argument if needed.
