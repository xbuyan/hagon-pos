package handlers

import (
	"context"
	"fmt"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"

	"pos-server/internal/models"
)

type SaleHandler struct {
	DB *pgxpool.Pool
}

// Create runs the whole checkout inside one transaction: it prices each line
// from the current product price (never trusts the client), decrements
// stock, and logs a stock_movement per item. This is what the POS terminal's
// checkout button calls; the response includes a receipt_no that the receipt
// printer service will later pick up and print.
func (h *SaleHandler) Create(c *gin.Context) {
	userID, _ := c.Get("user_id")

	var req models.CreateSaleRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if len(req.Items) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "sale must have at least one item"})
		return
	}

	ctx := context.Background()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer tx.Rollback(ctx)

	var subtotal int64
	type lineItem struct {
		productID   string
		name        string
		unitPrice   int64
		qty         int
		lineTotal   int64
		stockBefore int
	}
	lines := make([]lineItem, 0, len(req.Items))

	for _, item := range req.Items {
		var name string
		var priceCents int64
		var stockQty int
		err := tx.QueryRow(ctx,
			`SELECT name, price_cents, stock_qty FROM products WHERE id=$1 AND active=TRUE FOR UPDATE`,
			item.ProductID).Scan(&name, &priceCents, &stockQty)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("product %s not found or inactive", item.ProductID)})
			return
		}
		if stockQty < item.Quantity {
			c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("insufficient stock for %s", name)})
			return
		}

		lineTotal := priceCents * int64(item.Quantity)
		subtotal += lineTotal
		lines = append(lines, lineItem{
			productID: item.ProductID, name: name, unitPrice: priceCents,
			qty: item.Quantity, lineTotal: lineTotal, stockBefore: stockQty,
		})
	}

	total := subtotal - req.DiscountCents + req.TaxCents
	if total < 0 {
		total = 0
	}

	var changeCents *int64
	if req.AmountTenderedCents != nil {
		change := *req.AmountTenderedCents - total
		changeCents = &change
	}

	receiptNo := fmt.Sprintf("RCT-%d", time.Now().UnixNano())

	var saleID string
	err = tx.QueryRow(ctx, `
		INSERT INTO sales (receipt_no, cashier_id, subtotal_cents, discount_cents, tax_cents,
		                    total_cents, payment_method, amount_tendered_cents, change_cents)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		RETURNING id`,
		receiptNo, userID, subtotal, req.DiscountCents, req.TaxCents,
		total, req.PaymentMethod, req.AmountTenderedCents, changeCents,
	).Scan(&saleID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	for _, line := range lines {
		_, err = tx.Exec(ctx, `
			INSERT INTO sale_items (sale_id, product_id, product_name, unit_price_cents, quantity, line_total_cents)
			VALUES ($1, $2, $3, $4, $5, $6)`,
			saleID, line.productID, line.name, line.unitPrice, line.qty, line.lineTotal)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		_, err = tx.Exec(ctx, `UPDATE products SET stock_qty = stock_qty - $1, updated_at=now() WHERE id=$2`,
			line.qty, line.productID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		_, err = tx.Exec(ctx, `
			INSERT INTO stock_movements (product_id, change_qty, reason, reference_id, created_by)
			VALUES ($1, $2, 'sale', $3, $4)`,
			line.productID, -line.qty, saleID, userID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
	}

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"id":           saleID,
		"receipt_no":   receiptNo,
		"subtotal":     subtotal,
		"total":        total,
		"change_cents": changeCents,
		// The receipt-printer service (Go) will poll/subscribe on receipt_no
		// and mark `printed=true` once it has sent the job to the printer.
	})
}

// List powers both the manager's "today's sales" view and the admin panel's
// full sales history / reports (filterable by date range and cashier).
func (h *SaleHandler) List(c *gin.Context) {
	from := c.Query("from")
	to := c.Query("to")
	cashierID := c.Query("cashier_id")

	query := `SELECT id, receipt_no, cashier_id, subtotal_cents, discount_cents, tax_cents,
	                 total_cents, payment_method, amount_tendered_cents, change_cents,
	                 status, printed, created_at
	          FROM sales WHERE 1=1`
	args := []interface{}{}
	argN := 1

	if from != "" {
		query += fmt.Sprintf(" AND created_at >= $%d", argN)
		args = append(args, from)
		argN++
	}
	if to != "" {
		query += fmt.Sprintf(" AND created_at <= $%d", argN)
		args = append(args, to)
		argN++
	}
	if cashierID != "" {
		query += fmt.Sprintf(" AND cashier_id = $%d", argN)
		args = append(args, cashierID)
		argN++
	}
	query += " ORDER BY created_at DESC LIMIT 500"

	rows, err := h.DB.Query(context.Background(), query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	sales := []models.Sale{}
	for rows.Next() {
		var s models.Sale
		if err := rows.Scan(&s.ID, &s.ReceiptNo, &s.CashierID, &s.SubtotalCents, &s.DiscountCents, &s.TaxCents,
			&s.TotalCents, &s.PaymentMethod, &s.AmountTenderedCents, &s.ChangeCents,
			&s.Status, &s.Printed, &s.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		sales = append(sales, s)
	}

	c.JSON(http.StatusOK, sales)
}

func (h *SaleHandler) Get(c *gin.Context) {
	id := c.Param("id")
	ctx := context.Background()

	var s models.Sale
	err := h.DB.QueryRow(ctx, `
		SELECT id, receipt_no, cashier_id, subtotal_cents, discount_cents, tax_cents,
		       total_cents, payment_method, amount_tendered_cents, change_cents, status, printed, created_at
		FROM sales WHERE id=$1`, id,
	).Scan(&s.ID, &s.ReceiptNo, &s.CashierID, &s.SubtotalCents, &s.DiscountCents, &s.TaxCents,
		&s.TotalCents, &s.PaymentMethod, &s.AmountTenderedCents, &s.ChangeCents, &s.Status, &s.Printed, &s.CreatedAt)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "sale not found"})
		return
	}

	rows, err := h.DB.Query(ctx, `
		SELECT id, product_id, product_name, unit_price_cents, quantity, line_total_cents
		FROM sale_items WHERE sale_id=$1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	items := []models.SaleItem{}
	for rows.Next() {
		var item models.SaleItem
		if err := rows.Scan(&item.ID, &item.ProductID, &item.ProductName, &item.UnitPriceCents, &item.Quantity, &item.LineTotalCents); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	s.Items = items

	c.JSON(http.StatusOK, s)
}

// Void is admin-only: reverses stock and marks the sale voided rather than deleting it,
// preserving the audit trail.
func (h *SaleHandler) Void(c *gin.Context) {
	id := c.Param("id")
	userID, _ := c.Get("user_id")
	ctx := context.Background()

	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer tx.Rollback(ctx)

	var status string
	if err := tx.QueryRow(ctx, `SELECT status FROM sales WHERE id=$1 FOR UPDATE`, id).Scan(&status); err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "sale not found"})
		return
	}
	if status != "completed" {
		c.JSON(http.StatusConflict, gin.H{"error": "sale already " + status})
		return
	}

	rows, err := tx.Query(ctx, `SELECT product_id, quantity FROM sale_items WHERE sale_id=$1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	type restock struct {
		productID string
		qty       int
	}
	var restocks []restock
	for rows.Next() {
		var r restock
		if err := rows.Scan(&r.productID, &r.qty); err != nil {
			rows.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		restocks = append(restocks, r)
	}
	rows.Close()

	for _, r := range restocks {
		if _, err := tx.Exec(ctx, `UPDATE products SET stock_qty = stock_qty + $1 WHERE id=$2`, r.qty, r.productID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		if _, err := tx.Exec(ctx, `
			INSERT INTO stock_movements (product_id, change_qty, reason, reference_id, created_by)
			VALUES ($1, $2, 'void', $3, $4)`, r.productID, r.qty, id, userID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
	}

	if _, err := tx.Exec(ctx, `UPDATE sales SET status='voided' WHERE id=$1`, id); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"status": "voided"})
}
