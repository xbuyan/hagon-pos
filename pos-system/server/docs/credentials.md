# Development Login Accounts

These accounts are for local development/demo use only. Set strong passwords when provisioning them; never store real passwords in this file or use demo accounts in production.

| Role | Name | Email |
|---|---|---|
| Admin | Admin | admin@example.com |
| Procurement | Procurement Officer | procurement@example.com |
| Manager | Store Manager | manager@example.com |
| Sales person (cashier) | Sales Person | sales@example.com |
| Quality control officer | Quality Control Officer | quality@example.com |

From the `server` directory, create or reset the admin account and optionally provision the development staff accounts. Supply strong passwords locally:

```powershell
go run ./cmd/seed --email admin@example.com --password "<admin-password>" --demo-accounts --demo-password "<staff-password>"
```

Quality control uses the `quality_control_officer` role. Sales person uses the existing `cashier` role.
