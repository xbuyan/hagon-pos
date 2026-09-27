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

type LPOHandler struct {
	DB *db.DB
}

type lpoItemInput struct {
	ProductID       string `json:"product_id" binding:"required"`
	QuantityOrdered int    `json:"quantity_ordered" binding:"required,gt=0"`
	UnitCost        int64  `json:"unit_cost" binding:"required,min=0"`
}

type createLPORequest struct {
	PRID         *string        `json:"pr_id"`
	SupplierID   string         `json:"supplier_id" binding:"required"`
	ExpectedDate string         `json:"expected_date" binding:"required"` // YYYY-MM-DD
	Items        []lpoItemInput `json:"items" binding:"required,dive"`
}

// Create generates a new Local Purchase Order
func (h *LPOHandler) Create(c *gin.Context) {
	userID, _ := c.Get("user_id")
	userIDStr, _ := userID.(string)

	var req createLPORequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	expDate, err := time.Parse("2006-01-02", req.ExpectedDate)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "expected_date must be in YYYY-MM-DD format"})
		return
	}

	ctx := context.Background()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer tx.Rollback(ctx)

	// Generate sequential LPO number: LPO-YYYY-NNNN
	var seq int
	year := time.Now().Year()
	err = tx.QueryRow(ctx, `
		SELECT COALESCE(MAX(CAST(substr(lpo_number, 10) AS INTEGER)), 0) + 1
		FROM local_purchase_orders
		WHERE lpo_number LIKE ?`,
		fmt.Sprintf("LPO-%d-%%", year),
	).Scan(&seq)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate LPO sequence"})
		return
	}
	lpoNo := fmt.Sprintf("LPO-%d-%04d", year, seq)

	var totalAmount int64
	for _, it := range req.Items {
		totalAmount += it.UnitCost * int64(it.QuantityOrdered)
	}

	var lpoID string
	err = tx.QueryRow(ctx, `
		INSERT INTO local_purchase_orders (pr_id, supplier_id, status, expected_date, total_amount, created_by, lpo_number)
		VALUES (?1, ?2, 'draft', ?3, ?4, ?5, ?6)
		RETURNING id`,
		req.PRID, req.SupplierID, expDate, totalAmount, userIDStr, lpoNo,
	).Scan(&lpoID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	for _, item := range req.Items {
		lineTotal := item.UnitCost * int64(item.QuantityOrdered)
		_, err = tx.Exec(ctx, `
			INSERT INTO lpo_items (lpo_id, product_id, quantity_ordered, quantity_received, unit_cost, line_total)
			VALUES (?1, ?2, ?3, 0, ?4, ?5)`,
			lpoID, item.ProductID, item.QuantityOrdered, item.UnitCost, lineTotal)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
	}

	// Update PR if provided
	if req.PRID != nil && *req.PRID != "" {
		_, err = tx.Exec(ctx, `UPDATE purchase_requisitions SET status = 'converted_to_lpo' WHERE id = ?1`, *req.PRID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
	}

	utils.LogAuditTx(ctx, tx, userIDStr, "create", "local_purchase_order", lpoID, map[string]interface{}{"lpo_number": lpoNo, "status": "draft"})

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusCreated, gin.H{"id": lpoID, "lpo_number": lpoNo, "status": "draft"})
}

// List lists LPOs
func (h *LPOHandler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT lpo.id, lpo.pr_id, lpo.supplier_id, sup.name as supplier_name, lpo.status, lpo.expected_date, lpo.total_amount, lpo.created_by, u.name as created_by_name, lpo.lpo_number, lpo.created_at
		FROM local_purchase_orders lpo
		JOIN suppliers sup ON lpo.supplier_id = sup.id
		JOIN users u ON lpo.created_by = u.id
		ORDER BY lpo.created_at DESC`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	lpos := []models.LocalPurchaseOrder{}
	for rows.Next() {
		var lpo models.LocalPurchaseOrder
		err := rows.Scan(&lpo.ID, &lpo.PRID, &lpo.SupplierID, &lpo.SupplierName, &lpo.Status, &lpo.ExpectedDate, &lpo.TotalAmount, &lpo.CreatedBy, &lpo.CreatedByName, &lpo.LPONumber, &lpo.CreatedAt)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		lpos = append(lpos, lpo)
	}

	c.JSON(http.StatusOK, lpos)
}

// Get gets detail of a single LPO
func (h *LPOHandler) Get(c *gin.Context) {
	id := c.Param("id")
	ctx := context.Background()

	var lpo models.LocalPurchaseOrder
	err := h.DB.QueryRow(ctx, `
		SELECT lpo.id, lpo.pr_id, lpo.supplier_id, sup.name as supplier_name, lpo.status, lpo.expected_date, lpo.total_amount, lpo.created_by, u.name as created_by_name, lpo.lpo_number, lpo.created_at
		FROM local_purchase_orders lpo
		JOIN suppliers sup ON lpo.supplier_id = sup.id
		JOIN users u ON lpo.created_by = u.id
		WHERE lpo.id = ?1`, id,
	).Scan(&lpo.ID, &lpo.PRID, &lpo.SupplierID, &lpo.SupplierName, &lpo.Status, &lpo.ExpectedDate, &lpo.TotalAmount, &lpo.CreatedBy, &lpo.CreatedByName, &lpo.LPONumber, &lpo.CreatedAt)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "LPO not found"})
		return
	}

	rows, err := h.DB.Query(ctx, `
		SELECT lpi.id, lpi.lpo_id, lpi.product_id, p.name as product_name, lpi.quantity_ordered, lpi.quantity_received, lpi.unit_cost, lpi.line_total
		FROM lpo_items lpi
		JOIN products p ON lpi.product_id = p.id
		WHERE lpi.lpo_id = ?1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	items := []models.LPOItem{}
	for rows.Next() {
		var item models.LPOItem
		err := rows.Scan(&item.ID, &item.LPOID, &item.ProductID, &item.ProductName, &item.QuantityOrdered, &item.QuantityReceived, &item.UnitCost, &item.LineTotal)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	lpo.Items = items

	c.JSON(http.StatusOK, lpo)
}

// Send LPO to supplier
func (h *LPOHandler) Send(c *gin.Context) {
	id := c.Param("id")
	userID, _ := c.Get("user_id")
	userIDStr, _ := userID.(string)

	ctx := context.Background()
	_, err := h.DB.Exec(ctx, `UPDATE local_purchase_orders SET status = 'sent' WHERE id = ?1 AND status = 'draft'`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	utils.LogAudit(ctx, h.DB, userIDStr, "send", "local_purchase_order", id, map[string]interface{}{"status": "sent"})
	c.JSON(http.StatusOK, gin.H{"status": "sent"})
}

type receiveItemInput struct {
	ProductID        string `json:"product_id" binding:"required"`
	ReceivedQuantity int    `json:"received_quantity" binding:"required,gt=0"`
}

type receiveGoodsRequest struct {
	Items []receiveItemInput `json:"items" binding:"required,dive"`
}

// ReceiveGoods receives products against an LPO
func (h *LPOHandler) ReceiveGoods(c *gin.Context) {
	id := c.Param("id")
	userID, _ := c.Get("user_id")
	userIDStr, _ := userID.(string)

	var req receiveGoodsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	ctx := context.Background()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer tx.Rollback(ctx)

	// Fetch store to update stock levels (we'll default to the first store, or query creator's store_id)
	var storeID string
	err = tx.QueryRow(ctx, `SELECT store_id FROM users WHERE id = ?1`, userIDStr).Scan(&storeID)
	if err != nil || storeID == "" {
		// Fallback
		err = tx.QueryRow(ctx, `SELECT id FROM stores LIMIT 1`).Scan(&storeID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to find a store to restock"})
			return
		}
	}

	var currentStatus string
	err = tx.QueryRow(ctx, `SELECT status FROM local_purchase_orders WHERE id = ?1`, id).Scan(&currentStatus)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "LPO not found"})
		return
	}

	if currentStatus != "sent" && currentStatus != "partially_received" {
		c.JSON(http.StatusConflict, gin.H{"error": "can only receive goods against LPOs with status 'sent' or 'partially_received'"})
		return
	}

	for _, item := range req.Items {
		// Lock LPO line item
		var ordered, received int
		var unitCost int64
		err = tx.QueryRow(ctx, `
			SELECT quantity_ordered, quantity_received, unit_cost
			FROM lpo_items WHERE lpo_id = ?1 AND product_id = ?2`,
			id, item.ProductID).Scan(&ordered, &received, &unitCost)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("product %s not ordered in this LPO", item.ProductID)})
			return
		}

		if received+item.ReceivedQuantity > ordered {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("cannot receive more than ordered for product %s. Ordered: %d, Received: %d, New: %d", item.ProductID, ordered, received, item.ReceivedQuantity)})
			return
		}

		// Update lpo_items
		_, err = tx.Exec(ctx, `
			UPDATE lpo_items SET quantity_received = quantity_received + ?1
			WHERE lpo_id = ?2 AND product_id = ?3`,
			item.ReceivedQuantity, id, item.ProductID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		// Row-level lock stock_levels and increment
		_, err = tx.Exec(ctx, `
			INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
			VALUES (?1, ?2, ?3)
			ON CONFLICT (product_id, warehouse_id) DO UPDATE
			SET quantity_on_hand = stock_levels.quantity_on_hand + EXCLUDED.quantity_on_hand`,
			item.ProductID, storeID, item.ReceivedQuantity)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		// Aggregated products stock_qty for legacy code compatibility
		_, err = tx.Exec(ctx, `UPDATE products SET stock_qty = stock_qty + ?1, cost_cents = ?2 WHERE id = ?3`, item.ReceivedQuantity, unitCost, item.ProductID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		// Log stock movement
		_, err = tx.Exec(ctx, `
			INSERT INTO stock_movements (product_id, warehouse_id, movement_type, change_qty, reason, reference_type, reference_id, created_by)
			VALUES (?1, ?2, 'purchase', ?3, 'restock', 'lpo', ?4, ?5)`,
			item.ProductID, storeID, item.ReceivedQuantity, id, userIDStr)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
	}

	// Update status of LPO: check if fully received
	var unfulfilledCount int
	err = tx.QueryRow(ctx, `
		SELECT COUNT(*) FROM lpo_items
		WHERE lpo_id = ?1 AND quantity_received < quantity_ordered`, id).Scan(&unfulfilledCount)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	newStatus := "partially_received"
	if unfulfilledCount == 0 {
		newStatus = "received"
	}

	_, err = tx.Exec(ctx, `UPDATE local_purchase_orders SET status = ?1 WHERE id = ?2`, newStatus, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	utils.LogAuditTx(ctx, tx, userIDStr, "receive_goods", "local_purchase_order", id, map[string]interface{}{"from_status": currentStatus, "to_status": newStatus, "items_received": len(req.Items)})

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"status": newStatus})
}

// Cancel cancels the LPO
func (h *LPOHandler) Cancel(c *gin.Context) {
	id := c.Param("id")
	userID, _ := c.Get("user_id")
	userIDStr, _ := userID.(string)

	ctx := context.Background()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer tx.Rollback(ctx)

	var currentStatus string
	err = tx.QueryRow(ctx, `SELECT status FROM local_purchase_orders WHERE id = ?1`, id).Scan(&currentStatus)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "LPO not found"})
		return
	}

	if currentStatus == "received" || currentStatus == "partially_received" || currentStatus == "cancelled" {
		c.JSON(http.StatusConflict, gin.H{"error": "cannot cancel LPO once goods are received or already cancelled"})
		return
	}

	_, err = tx.Exec(ctx, `UPDATE local_purchase_orders SET status = 'cancelled' WHERE id = ?1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	utils.LogAuditTx(ctx, tx, userIDStr, "cancel", "local_purchase_order", id, map[string]interface{}{"from_status": currentStatus, "to_status": "cancelled"})

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"status": "cancelled"})
}

// PDF returns a PDF for the LPO
func (h *LPOHandler) PDF(c *gin.Context) {
	id := c.Param("id")
	ctx := context.Background()

	var lpo models.LocalPurchaseOrder
	err := h.DB.QueryRow(ctx, `
		SELECT lpo.id, lpo.pr_id, lpo.supplier_id, sup.name as supplier_name, lpo.status, lpo.expected_date, lpo.total_amount, lpo.created_by, u.name as created_by_name, lpo.lpo_number, lpo.created_at
		FROM local_purchase_orders lpo
		JOIN suppliers sup ON lpo.supplier_id = sup.id
		JOIN users u ON lpo.created_by = u.id
		WHERE lpo.id = ?1`, id,
	).Scan(&lpo.ID, &lpo.PRID, &lpo.SupplierID, &lpo.SupplierName, &lpo.Status, &lpo.ExpectedDate, &lpo.TotalAmount, &lpo.CreatedBy, &lpo.CreatedByName, &lpo.LPONumber, &lpo.CreatedAt)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "LPO not found"})
		return
	}

	rows, err := h.DB.Query(ctx, `
		SELECT lpi.id, lpi.lpo_id, lpi.product_id, p.name as product_name, lpi.quantity_ordered, lpi.quantity_received, lpi.unit_cost, lpi.line_total
		FROM lpo_items lpi
		JOIN products p ON lpi.product_id = p.id
		WHERE lpi.lpo_id = ?1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	items := []models.LPOItem{}
	for rows.Next() {
		var item models.LPOItem
		err := rows.Scan(&item.ID, &item.LPOID, &item.ProductID, &item.ProductName, &item.QuantityOrdered, &item.QuantityReceived, &item.UnitCost, &item.LineTotal)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	lpo.Items = items

	var supplier models.Supplier
	err = h.DB.QueryRow(ctx, `SELECT name, contact, payment_terms, lead_time_days FROM suppliers WHERE id = ?1`, lpo.SupplierID).
		Scan(&supplier.Name, &supplier.Contact, &supplier.PaymentTerms, &supplier.LeadTimeDays)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	pdfBytes, err := pdf.GenerateLPOPDF(lpo, supplier, lpo.CreatedByName)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate PDF: " + err.Error()})
		return
	}

	c.Header("Content-Type", "application/pdf")
	c.Header("Content-Disposition", fmt.Sprintf("attachment; filename=%s.pdf", lpo.LPONumber))
	c.Header("Content-Length", strconv.Itoa(len(pdfBytes)))
	c.Writer.Write(pdfBytes)
}

// Supplier handlers
func (h *LPOHandler) ListSuppliers(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, name, contact, payment_terms, lead_time_days, created_at FROM suppliers ORDER BY name`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	suppliers := []models.Supplier{}
	for rows.Next() {
		var s models.Supplier
		err := rows.Scan(&s.ID, &s.Name, &s.Contact, &s.PaymentTerms, &s.LeadTimeDays, &s.CreatedAt)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		suppliers = append(suppliers, s)
	}

	c.JSON(http.StatusOK, suppliers)
}

func (h *LPOHandler) CreateSupplier(c *gin.Context) {
	userID, _ := c.Get("user_id")
	userIDStr, _ := userID.(string)

	var req struct {
		Name         string `json:"name" binding:"required"`
		Contact      string `json:"contact"`
		PaymentTerms string `json:"payment_terms"`
		LeadTimeDays int    `json:"lead_time_days"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var id string
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO suppliers (name, contact, payment_terms, lead_time_days)
		VALUES (?1, ?2, ?3, ?4)
		RETURNING id`, req.Name, req.Contact, req.PaymentTerms, req.LeadTimeDays,
	).Scan(&id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	utils.LogAudit(context.Background(), h.DB, userIDStr, "create", "supplier", id, map[string]interface{}{"name": req.Name})

	c.JSON(http.StatusCreated, gin.H{"id": id})
}

func (h *LPOHandler) SupplierPerformance(c *gin.Context) {
	// Query supplier metrics: average lead time, and first-time full-fulfillment rate
	rows, err := h.DB.Query(context.Background(), `
		WITH lpo_fulfillment AS (
			SELECT 
				lpo.supplier_id,
				COUNT(*) as total_lpos,
				AVG(EXTRACT(EPOCH FROM (al.created_at - lpo.created_at))/86400) as avg_actual_lead_days,
				-- percentage of orders delivered fully where quantity_received = quantity_ordered
				COUNT(CASE WHEN lpo.status = 'received' THEN 1 END) * 100.0 / COUNT(*) as fulfillment_rate
			FROM local_purchase_orders lpo
			LEFT JOIN audit_logs al ON lpo.id = al.entity_id AND al.entity = 'local_purchase_order' AND al.action = 'receive_goods' AND lpo.status = 'received'
			WHERE lpo.status IN ('received', 'partially_received')
			GROUP BY lpo.supplier_id
		)
		SELECT s.id, s.name, s.lead_time_days, COALESCE(f.avg_actual_lead_days, 0.0) as actual_lead_days, COALESCE(f.fulfillment_rate, 0.0) as fulfillment_rate
		FROM suppliers s
		LEFT JOIN lpo_fulfillment f ON s.id = f.supplier_id
		ORDER BY s.name`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	type PerformanceMetric struct {
		SupplierID      string  `json:"supplier_id"`
		SupplierName    string  `json:"supplier_name"`
		TargetLeadDays  int     `json:"target_lead_days"`
		ActualLeadDays  float64 `json:"actual_lead_days"`
		FulfillmentRate float64 `json:"fulfillment_rate"`
	}

	metrics := []PerformanceMetric{}
	for rows.Next() {
		var m PerformanceMetric
		err := rows.Scan(&m.SupplierID, &m.SupplierName, &m.TargetLeadDays, &m.ActualLeadDays, &m.FulfillmentRate)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		metrics = append(metrics, m)
	}

	c.JSON(http.StatusOK, metrics)
}
