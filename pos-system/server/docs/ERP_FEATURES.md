# Hagon POS and ERP feature scope

This document records the requested product scope. The requirements below are
the target backlog, not a claim that every feature is already available.

Status labels in the implementation snapshot:

- **Available**: the documented workflow exists in the current release.
- **Partial**: a basic version exists; important listed capabilities remain.
- **Planned**: not implemented yet.

## 1. Inventory and warehouse

### Core

- Product master: SKU, barcode, size/color variants, units and conversions,
  categories, brands, and images.
- Stock by branch, warehouse, and bin/shelf location.
- Audited stock movement ledger with actor, time, reason, and movement type.
- Branch transfers with request, approval, dispatch, in-transit, and receipt.
- Full and cycle stock takes, count sheets, variance reports, and approved
  adjustments.
- Reason-coded damage, theft, expiry, and other stock write-offs.
- Lot/batch and serial tracking, expiry dates, and FEFO picking.
- Minimum/maximum levels, reorder points, and low-stock purchasing: kilogram
  products below 50 kg are automatically recorded as sent LPOs for enough stock
  to restore 50 kg when a supplier is assigned; products without a supplier
  require staff follow-up.
- FIFO and weighted-average valuation, including landed freight and duty.
- Bundles and kits with component stock deduction; reservations for quotes and
  online orders.
- Putaway, pick/pack, and mobile barcode scanning.
- Stock-on-hand, aging, dead-stock, fast/slow-mover, and valuation reports.

## 2. Procurement

### Core

- Supplier profiles, contacts, payment terms, price lists, ratings, and lead
  times.
- Internal purchase requisitions with approval workflow.
- Purchase orders with approval, supplier PDF/email delivery, and partial
  deliveries.
- GRNs against purchase orders, partial receipt, and quality checks.
- Three-way matching of purchase order, GRN, and supplier invoice.
- Supplier bills with due dates and tax handling.
- Supplier returns, debit/credit notes, partial payments, schedules, and
  statements.
- Reports for spend by supplier, price history, outstanding orders, and lead
  times.

## 3. Sales and CRM

### Core

- Customer profiles, contacts, KRA PIN, groups/tiers, and purchase history.
- Quotes that can convert to orders or invoices.
- Sales orders, backorders, partial delivery, and delivery notes.
- Standard, recurring, and proforma invoices with tax.
- Credit limits, payment terms, aging, statements, and overdue reminders.
- Cash, M-Pesa, bank, and cheque receipts with invoice allocation.
- Returns, refunds, credit notes, exchanges, and restock choices.
- Multiple/customer-specific price lists, bulk pricing, discounts, promotions,
  loyalty, gift cards, and store credit.
- CRM leads, pipeline stages, follow-ups, notes, and activity history.
- SMS/WhatsApp/email receipts and reminders; salesperson/product commissions.

## 4. Accounting and finance

### Core

- Customizable chart of accounts and account types.
- General ledger, double-entry journals, automatic posting from sales,
  purchases, and payroll, plus manual journals.
- Accounts receivable/payable aging, statements, write-offs, bill scheduling,
  and payment runs.
- VAT inclusive/exclusive, exempt and zero-rated handling, withholding tax, and
  KRA eTIMS integration.
- Multiple bank/cash accounts, statement import, reconciliation, and petty cash.
- Cashier shift opening float, cash in/out, expected-versus-counted close.
- Expenses with receipt attachment, approvals, and reimbursements.
- Fixed assets, depreciation, and disposal; multi-currency and exchange gains
  and losses.
- Department/branch budgets, period close/locks, and trial balance, P&L,
  balance sheet, cash flow, and tax reports.
- Source-linked audit trail for every posting.

## 5. HR and payroll

### Core

- Employee records, contracts, documents, KRA PIN, NSSF, and SHA numbers.
- Departments, positions, branches, and reporting lines.
- Attendance, shifts, rosters, overtime, leave balances, requests, approvals,
  and holidays.
- Salary structures, allowances, deductions, advances/loans, payslips, and
  bulk bank-payment files.
- Kenyan PAYE, NSSF, SHIF, and Affordable Housing Levy calculations and
  remittance reports.
- Sales-linked commissions/bonuses, payslip and leave self-service, and HR
  reports.

### Optional

- Recruitment and onboarding.
- Performance reviews, goals, training, and certifications.

## 6. Manufacturing

### Optional

- Multi-level BOMs, production orders, material consumption/backflush, work
  centers/routing, and MRP planning.
- Material/labor/overhead costing; co-products and by-products.
- Quality checkpoints, rejects/rework, subcontracting, and production
  efficiency/wastage/cost-variance reports.

## 7. Reporting and BI

### Core

- Sales by branch, product/category, cashier, customer, time period, and tender.
- Gross margin and discount impact by product/category/branch.
- Inventory valuation, turnover, stock-outs, aging, and reorder suggestions.
- Cashier void/refund/discount/shift-variance review.
- Customer repeat-rate/lifetime-value/churn and supplier spend/lead-time/price
  trends.
- Cash, receivables/payables, P&L, and live branch dashboards.
- Filterable/custom reports, saved views, PDF/Excel/CSV exports, and scheduled
  email reports.
- Demand forecasting and alerts for low stock, large refunds, negative margin,
  and overdue invoices.

## Cross-cutting requirements

- Action-level role permissions, including void, discount, and purchase
  approval.
- Multi-branch and multi-company data isolation.
- Auditable approval workflows.
- In-app, SMS, email, and WhatsApp notifications.
- Branded invoice, receipt, and purchase-order templates.
- Import/export, public API, and webhooks.
- Offline-first POS sync with idempotent retries and conflict handling.

## Current implementation snapshot

| Area | Status | Current behavior and important gaps |
|---|---|---|
| Inventory | Partial | Catalog basics, units, per-store stock levels, stock movements, adjustments, reorder thresholds, low-stock scan, and reports exist. Bins, transfers, count workflows, lot/serial tracking, FEFO, bundles, reservations, and FIFO/landed-cost valuation remain to be built. |
| Procurement | Partial | Suppliers, requisitions/approvals, LPOs, partial GRNs, and quality checks exist. Supplier invoice matching/payments, RFQs, returns, and supplier messaging remain. |
| Low-stock purchasing | Available (supplier-mapped) | The API scans each store hourly. When a product measured in kg falls below 50 kg, it records an LPO as sent in the app for the product's assigned supplier, orders enough to restore 50 kg, and notifies admins, managers, procurement, sales, and quality control to confirm receipt and follow up. Products without an assigned supplier get a pending requisition and alerts to complete supplier mapping. No email/SMS is sent to suppliers; staff must contact them. |
| Sales/invoicing | Partial | POS sales, invoice/receipt views and PDF, customer records, returns/refunds, and M-Pesa are available. Quotes, sales orders, credit accounts, full tax compliance/eTIMS, invoice allocations, and CRM automation remain. |
| Accountant access | Partial | The accountant role can access the accounting, finance, budget, expense, report, and reconciliation surfaces. Current accounting entries are simple records, not a full double-entry ledger/chart of accounts; automated posting and statutory reports remain. |
| HR/payroll | Partial | Employee, attendance, and payroll workflows exist; statutory calculations, self-service, and advanced HR workflows remain. |
| Manufacturing | Partial | Basic production records exist; BOM/MRP, routing, consumption, costing, and subcontracting remain. |
| Reporting/BI | Partial | Sales, financial, inventory, and reconciliation reports exist; custom builder, forecasting, scheduled exports, and broader analytics remain. |
| Cross-cutting | Partial | Server-side role checks, audit events, store-scoped workflows, in-app notifications, and POS sync for supported operations exist. Multi-company isolation, complete action-level permissions, external messaging, webhooks, and ERP-wide offline support remain. |

Low-stock automation records a supplier-linked LPO as **sent in the app** when
the product has an assigned supplier. It does not transmit a message to the
supplier; staff must confirm receipt and follow up. Products without a supplier
mapping remain in the approval workflow. The scan runs hourly and alerts are
in-app only.
