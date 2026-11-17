package notifications

import (
	"context"
	"fmt"
	"strings"
	"time"

	database "pos-server/internal/platform/database"
)

type Category string

const (
	LowStock           Category = "low_stock"
	Expiry             Category = "expiry"
	Payment            Category = "payment"
	FailedPayment      Category = "failed_payment"
	CustomerCredit     Category = "customer_credit"
	Supplier           Category = "supplier"
	PurchaseApproval   Category = "purchase_approval"
	ExpenseApproval    Category = "expense_approval"
	Refund             Category = "refund"
	SuspiciousActivity Category = "suspicious_activity"
	SalesTarget        Category = "sales_target"
	InvoiceOverdue     Category = "invoice_overdue"
	Payroll            Category = "payroll"
	Maintenance        Category = "maintenance"
	EmployeeLeave      Category = "employee_leave"
)

type Notification struct {
	ID        string     `json:"id"`
	Category  Category   `json:"category"`
	Title     string     `json:"title"`
	Message   string     `json:"message"`
	Link      string     `json:"link,omitempty"`
	CreatedAt time.Time  `json:"created_at"`
	ReadAt    *time.Time `json:"read_at"`
}

func NotifyUser(ctx context.Context, db *database.DB, userID string, category Category, title, message, link string) error {
	if !validCategory(category) {
		return fmt.Errorf("invalid notification category %q", category)
	}
	if strings.TrimSpace(userID) == "" || strings.TrimSpace(title) == "" || strings.TrimSpace(message) == "" {
		return fmt.Errorf("notification recipient, title, and message are required")
	}
	_, err := db.Exec(ctx, `
		INSERT INTO notifications (recipient_id, category, title, message, link)
		VALUES (?1, ?2, ?3, ?4, NULLIF(?5, ''))`,
		userID, string(category), strings.TrimSpace(title), strings.TrimSpace(message), strings.TrimSpace(link))
	return err
}

func NotifyRoles(ctx context.Context, db *database.DB, roles []string, category Category, title, message, link string) error {
	if !validCategory(category) {
		return fmt.Errorf("invalid notification category %q", category)
	}
	if len(roles) == 0 {
		return fmt.Errorf("at least one notification recipient role is required")
	}
	if strings.TrimSpace(title) == "" || strings.TrimSpace(message) == "" {
		return fmt.Errorf("notification title and message are required")
	}

	args := make([]any, len(roles))
	placeholders := make([]string, len(roles))
	for i, role := range roles {
		args[i] = role
		placeholders[i] = fmt.Sprintf("?%d", i+1)
	}
	rows, err := db.Query(ctx, `
		SELECT u.id FROM users u
		LEFT JOIN roles r ON r.id = u.role_id
		WHERE u.active = 1 AND u.status = 'active'
		AND (u.role IN (`+strings.Join(placeholders, ",")+`) OR r.name IN (`+strings.Join(placeholders, ",")+`))`,
		args...)
	if err != nil {
		return fmt.Errorf("find notification recipients: %w", err)
	}
	var recipientIDs []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return fmt.Errorf("read notification recipient: %w", err)
		}
		recipientIDs = append(recipientIDs, id)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return fmt.Errorf("read notification recipients: %w", err)
	}
	if err := rows.Close(); err != nil {
		return fmt.Errorf("close notification recipients: %w", err)
	}

	for _, id := range recipientIDs {
		if err := NotifyUser(ctx, db, id, category, title, message, link); err != nil {
			return fmt.Errorf("notify user %s: %w", id, err)
		}
	}
	return nil
}

func validCategory(category Category) bool {
	switch category {
	case LowStock, Expiry, Payment, FailedPayment, CustomerCredit, Supplier,
		PurchaseApproval, ExpenseApproval, Refund, SuspiciousActivity,
		SalesTarget, InvoiceOverdue, Payroll, Maintenance, EmployeeLeave:
		return true
	default:
		return false
	}
}
