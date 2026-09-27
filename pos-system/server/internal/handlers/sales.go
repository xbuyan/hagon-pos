package handlers

import (
	"context"
	"fmt"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"
	"pos-server/internal/db"

	"pos-server/internal/models"
	"pos-server/internal/utils"
	"pos-server/pkg/pdf"
)

type SaleHandler struct {
	DB *db.DB
}

// ============================================================
// CREATE SALE
// ============================================================

// Create creates a new sale and decreases product stock.
func (h *SaleHandler) Create(c *gin.Context) {
	userID, exists := c.Get("user_id")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "user not authenticated",
		})
		return
	}

	userIDStr, ok := userID.(string)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "invalid user id",
		})
		return
	}

	var req models.CreateSaleRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	if len(req.Items) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "sale must have at least one item",
		})
		return
	}

	if len(req.Payments) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "sale must have at least one payment method",
		})
		return
	}

	ctx := context.Background()

	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to start transaction",
		})
		return
	}

	defer tx.Rollback(ctx)

	// ------------------------------------------------------------
	// Get user's store
	// ------------------------------------------------------------

	var storeID, storeName, cashierName string

	err = tx.QueryRow(ctx, `
		SELECT u.store_id, COALESCE(s.name, ''), u.name
		FROM users u
		LEFT JOIN stores s ON s.id = u.store_id
		WHERE u.id = ?1
	`, userIDStr).Scan(&storeID, &storeName, &cashierName)

	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "user is not assigned to a store",
		})
		return
	}

	// ------------------------------------------------------------
	// Temporary line item structure
	// ------------------------------------------------------------

	type lineItem struct {
		id        string
		productID string
		name      string
		unitPrice int64
		qty       int
		lineTotal int64
	}

	var lines []lineItem
	var subtotal int64

	// ------------------------------------------------------------
	// Validate products and stock
	// ------------------------------------------------------------

	for _, item := range req.Items {
		var (
			name       string
			priceCents int64
			stockQty   int
			active     bool
		)

		err := tx.QueryRow(ctx, `
			SELECT
				name,
				price_cents,
				stock_qty,
				active
			FROM products
			WHERE id = ?1
		`, item.ProductID).Scan(
			&name,
			&priceCents,
			&stockQty,
			&active,
		)

		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": fmt.Sprintf(
					"product %s not found",
					item.ProductID,
				),
			})
			return
		}

		if !active {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": fmt.Sprintf(
					"product %s is inactive",
					name,
				),
			})
			return
		}

		if item.Quantity <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": fmt.Sprintf(
					"quantity for %s must be greater than zero",
					name,
				),
			})
			return
		}

		if stockQty < item.Quantity {
			c.JSON(http.StatusConflict, gin.H{
				"error": fmt.Sprintf(
					"insufficient stock for %s. Available: %d, Requested: %d",
					name,
					stockQty,
					item.Quantity,
				),
			})
			return
		}

		lineTotal := priceCents * int64(item.Quantity)
		subtotal += lineTotal

		lines = append(lines, lineItem{
			productID: item.ProductID,
			name:      name,
			unitPrice: priceCents,
			qty:       item.Quantity,
			lineTotal: lineTotal,
		})
	}

	// ------------------------------------------------------------
	// Calculate total
	// ------------------------------------------------------------

	if req.DiscountCents < 0 || req.DiscountCents > subtotal {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "discount must be between zero and the sale subtotal",
		})
		return
	}
	if req.TaxCents < 0 {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "tax cannot be negative",
		})
		return
	}

	total := subtotal - req.DiscountCents + req.TaxCents

	if total < 0 {
		total = 0
	}

	// ------------------------------------------------------------
	// Validate payments
	// ------------------------------------------------------------

	var paymentsTotal int64
	var mpesaTransactionIDs []string
	mpesaReceipts := make(map[string]string)

	for _, payment := range req.Payments {
		if payment.AmountCents <= 0 {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": "payment amount must be greater than zero",
			})
			return
		}

		if payment.Method == "mpesa" {
			if payment.Reference == nil || *payment.Reference == "" {
				c.JSON(http.StatusBadRequest, gin.H{
					"error": "M-Pesa payments must use a confirmed STK Push transaction",
				})
				return
			}
			var transactionID string
			var amountCents int64
			var mpesaReceipt string
			err := tx.QueryRow(ctx, `
				SELECT id, amount_cents, mpesa_receipt
				FROM mpesa_stk_transactions
				WHERE id = ?1
					AND created_by = ?2
					AND status = 'completed'
					AND sale_id IS NULL
			`, *payment.Reference, userIDStr).Scan(&transactionID, &amountCents, &mpesaReceipt)
			if err != nil || amountCents != payment.AmountCents {
				c.JSON(http.StatusConflict, gin.H{
					"error": "M-Pesa payment has not been confirmed for this amount",
				})
				return
			}
			mpesaTransactionIDs = append(mpesaTransactionIDs, transactionID)
			mpesaReceipts[transactionID] = mpesaReceipt
		}

		paymentsTotal += payment.AmountCents
	}

	if paymentsTotal < total {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": fmt.Sprintf(
				"insufficient payment. Total: %d, Paid: %d",
				total,
				paymentsTotal,
			),
		})
		return
	}

	// ------------------------------------------------------------
	// Calculate change
	// ------------------------------------------------------------

	var changeCents int64

	if req.AmountTenderedCents != nil {
		changeCents = *req.AmountTenderedCents - total
	} else {
		changeCents = paymentsTotal - total
	}

	if changeCents < 0 {
		changeCents = 0
	}

	// ------------------------------------------------------------
	// Receipt number
	// ------------------------------------------------------------

	receiptNo := fmt.Sprintf(
		"RCT-%d",
		time.Now().UnixNano(),
	)

	firstPaymentMethod := req.Payments[0].Method

	// ------------------------------------------------------------
	// Create sale
	// ------------------------------------------------------------

	var saleID string
	var createdAt time.Time

	err = tx.QueryRow(ctx, `
		INSERT INTO sales (
			receipt_no,
			cashier_id,
			store_id,
			customer_name,
			customer_phone,
			notes,
			subtotal_cents,
			discount_cents,
			tax_cents,
			total_cents,
			payment_method,
			amount_tendered_cents,
			change_cents
		)
		VALUES (
			?1,
			?2,
			?3,
			?4,
			?5,
			?6,
			?7,
			?8,
			?9,
			?10,
			?11,
			?12,
			?13
		)
		RETURNING id, created_at
	`,
		receiptNo,
		userIDStr,
		storeID,
		req.CustomerName,
		req.CustomerPhone,
		req.Notes,
		subtotal,
		req.DiscountCents,
		req.TaxCents,
		total,
		firstPaymentMethod,
		req.AmountTenderedCents,
		changeCents,
	).Scan(&saleID, &createdAt)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	for _, transactionID := range mpesaTransactionIDs {
		_, err = tx.Exec(ctx, `
			UPDATE mpesa_stk_transactions
			SET sale_id = ?1, updated_at = CURRENT_TIMESTAMP
			WHERE id = ?2 AND sale_id IS NULL
		`, saleID, transactionID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to associate M-Pesa payment with sale",
			})
			return
		}
	}

	// ============================================================
	// INSERT PAYMENTS
	// ============================================================

	payments := make([]models.Payment, 0, len(req.Payments))
	for _, payment := range req.Payments {
		paymentReference := payment.Reference
		if payment.Method == "mpesa" && payment.Reference != nil {
			receipt := mpesaReceipts[*payment.Reference]
			paymentReference = &receipt
		}
		var paymentID string
		err = tx.QueryRow(ctx, `
			INSERT INTO payments (
				sale_id,
				method,
				amount_cents,
				reference
			)
			VALUES (?1, ?2, ?3, ?4)
			RETURNING id
		`,
			saleID,
			payment.Method,
			payment.AmountCents,
			paymentReference,
		).Scan(&paymentID)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to record payment: " + err.Error(),
			})
			return
		}
		payments = append(payments, models.Payment{
			ID:          paymentID,
			SaleID:      saleID,
			Method:      payment.Method,
			AmountCents: payment.AmountCents,
			Reference:   paymentReference,
		})
	}

	// ============================================================
	// SALE ITEMS + STOCK
	// ============================================================

	items := make([]models.SaleItem, 0, len(lines))
	for i := range lines {
		line := &lines[i]

		// --------------------------------------------------------
		// Insert sale item
		// --------------------------------------------------------

		err = tx.QueryRow(ctx, `
			INSERT INTO sale_items (
				sale_id,
				product_id,
				product_name,
				unit_price_cents,
				quantity,
				line_total_cents
			)
			VALUES (?1, ?2, ?3, ?4, ?5, ?6)
			RETURNING id
		`,
			saleID,
			line.productID,
			line.name,
			line.unitPrice,
			line.qty,
			line.lineTotal,
		).Scan(&line.id)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}
		items = append(items, models.SaleItem{
			ID:             line.id,
			SaleID:         saleID,
			ProductID:      line.productID,
			ProductName:    line.name,
			UnitPriceCents: line.unitPrice,
			Quantity:       line.qty,
			LineTotalCents: line.lineTotal,
		})

		// --------------------------------------------------------
		// Update old product stock
		// --------------------------------------------------------

		_, err = tx.Exec(ctx, `
			UPDATE products
			SET
				stock_qty = stock_qty - ?1,
				updated_at = CURRENT_TIMESTAMP
			WHERE id = ?2
		`,
			line.qty,
			line.productID,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to update product stock: " + err.Error(),
			})
			return
		}

		// --------------------------------------------------------
		// Update stock_levels
		// --------------------------------------------------------

		result, err := tx.Exec(ctx, `
			UPDATE stock_levels
			SET quantity_on_hand = quantity_on_hand - ?1
			WHERE product_id = ?2
			AND warehouse_id = ?3
			AND quantity_on_hand >= ?1
		`,
			line.qty,
			line.productID,
			storeID,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to update stock level: " + err.Error(),
			})
			return
		}

		if result.RowsAffected() == 0 {
			c.JSON(http.StatusConflict, gin.H{
				"error": fmt.Sprintf(
					"insufficient stock for product %s in this store",
					line.name,
				),
			})
			return
		}

		// --------------------------------------------------------
		// Record stock movement
		//
		// IMPORTANT:
		// Uses change_qty, NOT quantity.
		// --------------------------------------------------------

		_, err = tx.Exec(ctx, `
			INSERT INTO stock_movements (
				product_id,
				warehouse_id,
				change_qty,
				reason,
				movement_type,
				reference_type,
				reference_id,
				created_by
			)
			VALUES (
				?1,
				?2,
				?3,
				?4,
				?5,
				?6,
				?7,
				?8
			)
		`,
			line.productID,
			storeID,
			-line.qty,
			"sale",
			"sale",
			"sale",
			saleID,
			userIDStr,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to record stock movement: " + err.Error(),
			})
			return
		}
	}

	// ------------------------------------------------------------
	// Audit log
	// ------------------------------------------------------------

	utils.LogAuditTx(
		ctx,
		tx,
		userIDStr,
		"checkout",
		"sale",
		saleID,
		map[string]interface{}{
			"receipt_no": receiptNo,
			"total":      total,
		},
	)

	// ------------------------------------------------------------
	// Commit
	// ------------------------------------------------------------

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	c.JSON(http.StatusCreated, models.Sale{
		ID:                  saleID,
		ReceiptNo:           receiptNo,
		StoreID:             storeID,
		StoreName:           storeName,
		CashierID:           userIDStr,
		CashierName:         cashierName,
		SubtotalCents:       subtotal,
		DiscountCents:       req.DiscountCents,
		TaxCents:            req.TaxCents,
		TotalCents:          total,
		PaymentMethod:       firstPaymentMethod,
		CustomerName:        req.CustomerName,
		CustomerPhone:       req.CustomerPhone,
		Notes:               req.Notes,
		AmountTenderedCents: req.AmountTenderedCents,
		ChangeCents:         &changeCents,
		Status:              "completed",
		Printed:             false,
		CreatedAt:           createdAt,
		Items:               items,
		Payments:            payments,
	})
}

// ============================================================
// LIST SALES
// ============================================================

// List returns sales.
func (h *SaleHandler) List(c *gin.Context) {
	ctx := context.Background()

	from := c.Query("from")
	to := c.Query("to")
	cashierID := c.Query("cashier_id")

	query := `
		SELECT
			s.id,
			s.receipt_no,
			s.cashier_id,
			u.name AS cashier_name,
			s.subtotal_cents,
			s.discount_cents,
			s.tax_cents,
			s.total_cents,
			s.payment_method,
			s.amount_tendered_cents,
			s.change_cents,
			s.status,
			s.printed,
			COALESCE(s.customer_name, ''),
			COALESCE(s.customer_phone, ''),
			COALESCE(s.notes, ''),
			s.created_at
		FROM sales s
		JOIN users u ON s.cashier_id = u.id
		WHERE 1 = 1
	`

	args := []interface{}{}
	argN := 1

	if from != "" {
		query += fmt.Sprintf(
			" AND s.created_at >= $%d",
			argN,
		)

		args = append(args, from)
		argN++
	}

	if to != "" {
		query += fmt.Sprintf(
			" AND s.created_at <= $%d",
			argN,
		)

		args = append(args, to)
		argN++
	}

	if cashierID != "" {
		query += fmt.Sprintf(
			" AND s.cashier_id = $%d",
			argN,
		)

		args = append(args, cashierID)
		argN++
	}

	query += `
		ORDER BY s.created_at DESC
		LIMIT 500
	`

	rows, err := h.DB.Query(ctx, query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	defer rows.Close()

	sales := []models.Sale{}

	for rows.Next() {
		var s models.Sale

		err := rows.Scan(
			&s.ID,
			&s.ReceiptNo,
			&s.CashierID,
			&s.CashierName,
			&s.SubtotalCents,
			&s.DiscountCents,
			&s.TaxCents,
			&s.TotalCents,
			&s.PaymentMethod,
			&s.AmountTenderedCents,
			&s.ChangeCents,
			&s.Status,
			&s.Printed,
			&s.CustomerName,
			&s.CustomerPhone,
			&s.Notes,
			&s.CreatedAt,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		sales = append(sales, s)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, sales)
}

// ============================================================
// GET SALE
// ============================================================

// Get returns one sale and its items.
func (h *SaleHandler) Get(c *gin.Context) {
	id := c.Param("id")
	ctx := context.Background()

	var s models.Sale

	err := h.DB.QueryRow(ctx, `
		SELECT
			s.id,
			s.receipt_no,
			s.cashier_id,
			u.name AS cashier_name,
			s.subtotal_cents,
			s.discount_cents,
			s.tax_cents,
			s.total_cents,
			s.payment_method,
			s.amount_tendered_cents,
			s.change_cents,
			s.status,
			s.printed,
			COALESCE(s.customer_name, ''),
			COALESCE(s.customer_phone, ''),
			COALESCE(s.notes, ''),
			s.created_at
		FROM sales s
		JOIN users u ON s.cashier_id = u.id
		WHERE s.id = ?1
	`,
		id,
	).Scan(
		&s.ID,
		&s.ReceiptNo,
		&s.CashierID,
		&s.CashierName,
		&s.SubtotalCents,
		&s.DiscountCents,
		&s.TaxCents,
		&s.TotalCents,
		&s.PaymentMethod,
		&s.AmountTenderedCents,
		&s.ChangeCents,
		&s.Status,
		&s.Printed,
		&s.CustomerName,
		&s.CustomerPhone,
		&s.Notes,
		&s.CreatedAt,
	)

	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "sale not found",
		})
		return
	}

	rows, err := h.DB.Query(ctx, `
		SELECT
			id,
			product_id,
			product_name,
			unit_price_cents,
			quantity,
			line_total_cents
		FROM sale_items
		WHERE sale_id = ?1
		ORDER BY id
	`, id)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	defer rows.Close()

	items := []models.SaleItem{}

	for rows.Next() {
		var item models.SaleItem

		if err := rows.Scan(
			&item.ID,
			&item.ProductID,
			&item.ProductName,
			&item.UnitPriceCents,
			&item.Quantity,
			&item.LineTotalCents,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		items = append(items, item)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	s.Items = items

	c.JSON(http.StatusOK, s)
}

// ============================================================
// VOID SALE
// ============================================================

// Void cancels a completed sale and restores stock.
func (h *SaleHandler) Void(c *gin.Context) {
	id := c.Param("id")

	userID, exists := c.Get("user_id")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "user not authenticated",
		})
		return
	}

	userIDStr, ok := userID.(string)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "invalid user id",
		})
		return
	}

	ctx := context.Background()

	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	defer tx.Rollback(ctx)

	// ------------------------------------------------------------
	// Get sale status
	// ------------------------------------------------------------

	var status string

	err = tx.QueryRow(ctx, `
		SELECT status
		FROM sales
		WHERE id = ?1
	`, id).Scan(&status)

	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "sale not found",
		})
		return
	}

	if status != "completed" {
		c.JSON(http.StatusConflict, gin.H{
			"error": "sale already " + status,
		})
		return
	}

	// ------------------------------------------------------------
	// Get user's store
	// ------------------------------------------------------------

	var storeID string

	err = tx.QueryRow(ctx, `
		SELECT store_id
		FROM users
		WHERE id = ?1
	`, userIDStr).Scan(&storeID)

	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "user is not assigned to a store",
		})
		return
	}

	// ------------------------------------------------------------
	// Get sale items
	// ------------------------------------------------------------

	rows, err := tx.Query(ctx, `
		SELECT product_id, quantity
		FROM sale_items
		WHERE sale_id = ?1
	`, id)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	type restock struct {
		productID string
		qty       int
	}

	var restocks []restock

	for rows.Next() {
		var r restock

		if err := rows.Scan(
			&r.productID,
			&r.qty,
		); err != nil {
			rows.Close()

			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		restocks = append(restocks, r)
	}

	rows.Close()

	// ------------------------------------------------------------
	// Restore stock
	// ------------------------------------------------------------

	for _, item := range restocks {

		// Old products stock.
		_, err = tx.Exec(ctx, `
			UPDATE products
			SET
				stock_qty = stock_qty + ?1,
				updated_at = CURRENT_TIMESTAMP
			WHERE id = ?2
		`,
			item.qty,
			item.productID,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		// New stock_levels table.
		_, err = tx.Exec(ctx, `
			UPDATE stock_levels
			SET quantity_on_hand = quantity_on_hand + ?1
			WHERE product_id = ?2
			AND warehouse_id = ?3
		`,
			item.qty,
			item.productID,
			storeID,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to restore stock level: " + err.Error(),
			})
			return
		}

		// --------------------------------------------------------
		// Record movement
		// --------------------------------------------------------

		_, err = tx.Exec(ctx, `
			INSERT INTO stock_movements (
				product_id,
				warehouse_id,
				change_qty,
				reason,
				movement_type,
				reference_type,
				reference_id,
				created_by
			)
			VALUES (
				?1,
				?2,
				?3,
				?4,
				?5,
				?6,
				?7,
				?8
			)
		`,
			item.productID,
			storeID,
			item.qty,
			"void",
			"return",
			"sale",
			id,
			userIDStr,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to record void movement: " + err.Error(),
			})
			return
		}
	}

	// ------------------------------------------------------------
	// Update sale
	// ------------------------------------------------------------

	_, err = tx.Exec(ctx, `
		UPDATE sales
		SET status = 'voided'
		WHERE id = ?1
	`, id)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	utils.LogAuditTx(
		ctx,
		tx,
		userIDStr,
		"void",
		"sale",
		id,
		nil,
	)

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"status": "voided",
	})
}

// ============================================================
// RETURN SALE
// ============================================================

// ReturnSale restores stock for selected items.
func (h *SaleHandler) ReturnSale(c *gin.Context) {
	id := c.Param("id")

	userID, exists := c.Get("user_id")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "user not authenticated",
		})
		return
	}

	userIDStr, ok := userID.(string)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "invalid user id",
		})
		return
	}

	var req returnSaleRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	ctx := context.Background()

	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	defer tx.Rollback(ctx)

	// ------------------------------------------------------------
	// Get sale status
	// ------------------------------------------------------------

	var status string

	err = tx.QueryRow(ctx, `
		SELECT status
		FROM sales
		WHERE id = ?1
	`, id).Scan(&status)

	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "sale not found",
		})
		return
	}

	if status != "completed" {
		c.JSON(http.StatusConflict, gin.H{
			"error": "can only return products from completed sales",
		})
		return
	}

	// ------------------------------------------------------------
	// Get user's store
	// ------------------------------------------------------------

	var storeID string

	err = tx.QueryRow(ctx, `
		SELECT store_id
		FROM users
		WHERE id = ?1
	`, userIDStr).Scan(&storeID)

	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "user is not assigned to a store",
		})
		return
	}

	// ------------------------------------------------------------
	// Process each returned item
	// ------------------------------------------------------------

	for _, item := range req.Items {

		var orderedQty int

		err = tx.QueryRow(ctx, `
			SELECT quantity
			FROM sale_items
			WHERE sale_id = ?1
			AND product_id = ?2
		`,
			id,
			item.ProductID,
		).Scan(&orderedQty)

		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": fmt.Sprintf(
					"product %s was not part of this sale",
					item.ProductID,
				),
			})
			return
		}

		if item.Quantity > orderedQty {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": fmt.Sprintf(
					"cannot return more than purchased quantity: %d",
					orderedQty,
				),
			})
			return
		}

		// --------------------------------------------------------
		// Restore product stock
		// --------------------------------------------------------

		_, err = tx.Exec(ctx, `
			UPDATE products
			SET
				stock_qty = stock_qty + ?1,
				updated_at = CURRENT_TIMESTAMP
			WHERE id = ?2
		`,
			item.Quantity,
			item.ProductID,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to restore product stock: " + err.Error(),
			})
			return
		}

		// --------------------------------------------------------
		// Restore stock_levels
		// --------------------------------------------------------

		_, err = tx.Exec(ctx, `
			UPDATE stock_levels
			SET quantity_on_hand = quantity_on_hand + ?1
			WHERE product_id = ?2
			AND warehouse_id = ?3
		`,
			item.Quantity,
			item.ProductID,
			storeID,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to restore stock level: " + err.Error(),
			})
			return
		}

		// --------------------------------------------------------
		// Record stock movement
		//
		// IMPORTANT:
		// change_qty is used, NOT quantity.
		// --------------------------------------------------------

		_, err = tx.Exec(ctx, `
			INSERT INTO stock_movements (
				product_id,
				warehouse_id,
				change_qty,
				reason,
				movement_type,
				reference_type,
				reference_id,
				created_by
			)
			VALUES (
				?1,
				?2,
				?3,
				?4,
				?5,
				?6,
				?7,
				?8
			)
		`,
			item.ProductID,
			storeID,
			item.Quantity,
			"return",
			"return",
			"sale",
			id,
			userIDStr,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": "failed to record return movement: " + err.Error(),
			})
			return
		}
	}

	// ------------------------------------------------------------
	// Mark sale refunded
	// ------------------------------------------------------------

	_, err = tx.Exec(ctx, `
		UPDATE sales
		SET status = 'refunded'
		WHERE id = ?1
	`, id)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	utils.LogAuditTx(
		ctx,
		tx,
		userIDStr,
		"refund",
		"sale",
		id,
		map[string]interface{}{
			"reason": req.Reason,
			"items":  req.Items,
		},
	)

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"status": "returned",
	})
}

// ============================================================
// PDF
// ============================================================

// PDF generates a receipt PDF.
func (h *SaleHandler) PDF(c *gin.Context) {
	id := c.Param("id")
	ctx := context.Background()

	var s models.Sale

	err := h.DB.QueryRow(ctx, `
		SELECT
			s.id,
			s.receipt_no,
			s.cashier_id,
			u.name AS cashier_name,
			s.subtotal_cents,
			s.discount_cents,
			s.tax_cents,
			s.total_cents,
			s.payment_method,
			s.amount_tendered_cents,
			s.change_cents,
			s.status,
			s.printed,
			COALESCE(s.customer_name, ''),
			COALESCE(s.customer_phone, ''),
			COALESCE(s.notes, ''),
			s.created_at
		FROM sales s
		JOIN users u ON s.cashier_id = u.id
		WHERE s.id = ?1
	`,
		id,
	).Scan(
		&s.ID,
		&s.ReceiptNo,
		&s.CashierID,
		&s.CashierName,
		&s.SubtotalCents,
		&s.DiscountCents,
		&s.TaxCents,
		&s.TotalCents,
		&s.PaymentMethod,
		&s.AmountTenderedCents,
		&s.ChangeCents,
		&s.Status,
		&s.Printed,
		&s.CustomerName,
		&s.CustomerPhone,
		&s.Notes,
		&s.CreatedAt,
	)

	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "sale not found",
		})
		return
	}

	rows, err := h.DB.Query(ctx, `
		SELECT
			id,
			product_id,
			product_name,
			unit_price_cents,
			quantity,
			line_total_cents
		FROM sale_items
		WHERE sale_id = ?1
		ORDER BY id
	`, id)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	defer rows.Close()

	items := []models.SaleItem{}

	for rows.Next() {
		var item models.SaleItem

		if err := rows.Scan(
			&item.ID,
			&item.ProductID,
			&item.ProductName,
			&item.UnitPriceCents,
			&item.Quantity,
			&item.LineTotalCents,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		items = append(items, item)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	s.Items = items

	pdfBytes, err := pdf.GenerateReceiptPDF(
		s,
		"",
		"Thank you for shopping with us!",
	)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to generate receipt PDF: " + err.Error(),
		})
		return
	}

	c.Header("Content-Type", "application/pdf")

	c.Header(
		"Content-Disposition",
		fmt.Sprintf(
			"attachment; filename=%s.pdf",
			s.ReceiptNo,
		),
	)

	c.Header(
		"Content-Length",
		strconv.Itoa(len(pdfBytes)),
	)

	_, _ = c.Writer.Write(pdfBytes)
}

// REQUEST TYPES

type returnItemInput struct {
	ProductID string `json:"product_id" binding:"required"`
	Quantity  int    `json:"quantity" binding:"required,gt=0"`
}

type returnSaleRequest struct {
	Reason string            `json:"reason" binding:"required"`
	Items  []returnItemInput `json:"items" binding:"required,min=1,dive"`
}
