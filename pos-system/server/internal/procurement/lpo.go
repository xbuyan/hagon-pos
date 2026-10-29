package procurement

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"pos-server/internal/audit"
	"pos-server/internal/models"
	"pos-server/internal/notifications"
	database "pos-server/internal/platform/database"
	"pos-server/pkg/pdf"

	"github.com/gin-gonic/gin"
)

type LPOHandler struct {
	DB *database.DB
}

type lpoItemInput struct {
	ProductID       string `json:"product_id"`
	ProductName     string `json:"product_name"`
	Unit            string `json:"unit"`
	QuantityOrdered int    `json:"quantity_ordered" binding:"required,gt=0"`
	UnitCost        *int64 `json:"unit_cost" binding:"required,gte=0"`
}

type lpoSupplierInput struct {
	Name         string `json:"name"`
	Contact      string `json:"contact"`
	PaymentTerms string `json:"payment_terms"`
	LeadTimeDays int    `json:"lead_time_days"`
}

type createLPORequest struct {
	PRID           *string           `json:"pr_id"`
	IdempotencyKey string            `json:"idempotency_key"`
	DeviceID       string            `json:"device_id"`
	SupplierID     string            `json:"supplier_id"`
	Supplier       *lpoSupplierInput `json:"supplier"`
	ExpectedDate   string            `json:"expected_date" binding:"required"` // YYYY-MM-DD
	Items          []lpoItemInput    `json:"items" binding:"required,dive"`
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
	if len(req.Items) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "at least one LPO item is required"})
		return
	}
	req.SupplierID = strings.TrimSpace(req.SupplierID)
	if (req.SupplierID == "") == (req.Supplier == nil) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "select an existing supplier or provide a new supplier"})
		return
	}
	if req.Supplier != nil {
		req.Supplier.Name = strings.TrimSpace(req.Supplier.Name)
		req.Supplier.Contact = strings.TrimSpace(req.Supplier.Contact)
		req.Supplier.PaymentTerms = strings.TrimSpace(req.Supplier.PaymentTerms)
		if req.Supplier.Name == "" || req.Supplier.LeadTimeDays < 0 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "manual supplier name is required and lead time cannot be negative"})
			return
		}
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
	if key := strings.TrimSpace(req.IdempotencyKey); key != "" {
		var existingID, existingNumber, existingStatus string
		err := tx.QueryRow(ctx, `
			SELECT id, lpo_number, status FROM local_purchase_orders WHERE idempotency_key = ?1`, key).
			Scan(&existingID, &existingNumber, &existingStatus)
		if err == nil {
			c.JSON(http.StatusOK, gin.H{"id": existingID, "lpo_number": existingNumber, "status": existingStatus, "idempotency_key": key, "already_processed": true})
			return
		}
		if err != sql.ErrNoRows {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not check LPO idempotency"})
			return
		}
	}
	var approvedRequisitionItems map[string]struct {
		quantity int
		unitCost int64
	}
	if req.PRID != nil && *req.PRID != "" {
		var requisitionStatus string
		err := tx.QueryRow(ctx, `SELECT status FROM purchase_requisitions WHERE id = ?1`, *req.PRID).Scan(&requisitionStatus)
		if err == sql.ErrNoRows {
			c.JSON(http.StatusNotFound, gin.H{"error": "purchase requisition not found"})
			return
		}
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not verify purchase requisition"})
			return
		}
		if requisitionStatus != "approved" {
			c.JSON(http.StatusConflict, gin.H{"error": "purchase requisition must be approved before creating an LPO"})
			return
		}
		rows, err := tx.Query(ctx, `
			SELECT product_id, quantity_requested, estimated_unit_cost
			FROM purchase_requisition_items WHERE pr_id = ?1`, *req.PRID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load approved requisition items"})
			return
		}
		approvedRequisitionItems = make(map[string]struct {
			quantity int
			unitCost int64
		})
		for rows.Next() {
			var productID string
			var item struct {
				quantity int
				unitCost int64
			}
			if err := rows.Scan(&productID, &item.quantity, &item.unitCost); err != nil {
				rows.Close()
				c.JSON(http.StatusInternalServerError, gin.H{"error": "could not read approved requisition items"})
				return
			}
			approvedRequisitionItems[productID] = item
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not read approved requisition items"})
			return
		}
		if err := rows.Close(); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not close approved requisition items"})
			return
		}
		if len(approvedRequisitionItems) == 0 || len(req.Items) != len(approvedRequisitionItems) {
			c.JSON(http.StatusConflict, gin.H{"error": "LPO items must match the approved requisition"})
			return
		}
		seenProducts := make(map[string]struct{}, len(req.Items))
		for _, item := range req.Items {
			approved, exists := approvedRequisitionItems[item.ProductID]
			if !exists || item.ProductID == "" || item.UnitCost == nil || item.QuantityOrdered != approved.quantity ||
				*item.UnitCost > approved.unitCost {
				c.JSON(http.StatusConflict, gin.H{"error": "LPO items must match the approved requisition quantities and estimated costs"})
				return
			}
			if _, duplicate := seenProducts[item.ProductID]; duplicate {
				c.JSON(http.StatusConflict, gin.H{"error": "an approved requisition product can only appear once in the LPO"})
				return
			}
			seenProducts[item.ProductID] = struct{}{}
		}
	}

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

	manualSupplierCreated := false
	if req.Supplier != nil {
		err = tx.QueryRow(ctx, `
			INSERT INTO suppliers (name, contact, payment_terms, lead_time_days)
			VALUES (?1, NULLIF(?2, ''), NULLIF(?3, ''), ?4)
			ON CONFLICT(name) DO NOTHING
			RETURNING id`,
			req.Supplier.Name, req.Supplier.Contact, req.Supplier.PaymentTerms, req.Supplier.LeadTimeDays,
		).Scan(&req.SupplierID)
		if err == sql.ErrNoRows {
			err = tx.QueryRow(ctx, `SELECT id FROM suppliers WHERE name = ?1`, req.Supplier.Name).Scan(&req.SupplierID)
		} else if err == nil {
			manualSupplierCreated = true
		}
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save manual supplier"})
			return
		}
	}

	var totalAmount int64
	for _, it := range req.Items {
		totalAmount += *it.UnitCost * int64(it.QuantityOrdered)
	}

	var lpoID string
	err = tx.QueryRow(ctx, `
		INSERT INTO local_purchase_orders (pr_id, supplier_id, status, expected_date, total_amount, created_by, lpo_number, idempotency_key)
		VALUES (?1, ?2, 'draft', ?3, ?4, ?5, ?6, NULLIF(?7, ''))
		RETURNING id`,
		req.PRID, req.SupplierID, expDate, totalAmount, userIDStr, lpoNo, strings.TrimSpace(req.IdempotencyKey),
	).Scan(&lpoID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	for _, item := range req.Items {
		itemName := item.ProductName
		itemUnit := strings.TrimSpace(item.Unit)
		if item.ProductID == "" {
			itemName = strings.TrimSpace(itemName)
			if itemName == "" {
				c.JSON(http.StatusBadRequest, gin.H{"error": "product_name is required for manual LPO items"})
				return
			}
			if itemUnit == "" {
				itemUnit = "pcs"
			}
		} else {
			err = tx.QueryRow(ctx, `SELECT name, unit FROM products WHERE id = ?1`, item.ProductID).Scan(&itemName, &itemUnit)
			if err != nil {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("product %s not found", item.ProductID)})
				return
			}
		}

		unitCost := *item.UnitCost
		lineTotal := unitCost * int64(item.QuantityOrdered)
		_, err = tx.Exec(ctx, `
			INSERT INTO lpo_items (lpo_id, product_id, item_name, unit, quantity_ordered, quantity_received, unit_cost, line_total)
			VALUES (?1, NULLIF(?2, ''), ?3, ?4, ?5, 0, ?6, ?7)`,
			lpoID, item.ProductID, itemName, itemUnit, item.QuantityOrdered, unitCost, lineTotal)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
	}

	// Update PR if provided
	if req.PRID != nil && *req.PRID != "" {
		result, updateErr := tx.Exec(ctx, `UPDATE purchase_requisitions SET status = 'converted_to_lpo' WHERE id = ?1 AND status = 'approved'`, *req.PRID)
		err = updateErr
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		affected := result.RowsAffected()
		if affected != 1 {
			c.JSON(http.StatusConflict, gin.H{"error": "purchase requisition must be approved before creating an LPO"})
			return
		}
	}

	audit.LogAuditTx(ctx, tx, userIDStr, "create", "local_purchase_order", lpoID, map[string]interface{}{"lpo_number": lpoNo, "status": "draft"})
	if manualSupplierCreated {
		audit.LogAuditTx(ctx, tx, userIDStr, "create", "supplier", req.SupplierID, map[string]interface{}{"name": req.Supplier.Name})
	}

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if manualSupplierCreated {
		if err := notifications.NotifyRoles(ctx, h.DB, []string{"admin", "manager", "procurement"},
			notifications.Supplier, "New supplier added", req.Supplier.Name+" was added while creating an LPO.", "/procurement"); err != nil {
			log.Printf("notify new LPO supplier %s: %v", req.Supplier.Name, err)
		}
	}

	c.JSON(http.StatusCreated, gin.H{"id": lpoID, "lpo_number": lpoNo, "status": "draft", "idempotency_key": req.IdempotencyKey})
}

// List lists LPOs
func (h *LPOHandler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT lpo.id, lpo.pr_id, lpo.supplier_id, sup.name as supplier_name, lpo.status, lpo.expected_date, lpo.total_amount, lpo.created_by, u.name as created_by_name, lpo.lpo_number, lpo.created_at,
		       COALESCE(lpi.id, ''), COALESCE(lpi.lpo_id, ''), COALESCE(lpi.product_id, ''),
		       COALESCE(lpi.item_name, p.name, ''), COALESCE(lpi.unit, p.unit, 'pcs'), COALESCE(lpi.quantity_ordered, 0),
		       COALESCE(lpi.quantity_received, 0), COALESCE(lpi.unit_cost, 0), COALESCE(lpi.line_total, 0)
		FROM local_purchase_orders lpo
		JOIN suppliers sup ON lpo.supplier_id = sup.id
		JOIN users u ON lpo.created_by = u.id
		LEFT JOIN lpo_items lpi ON lpi.lpo_id = lpo.id
		LEFT JOIN products p ON p.id = lpi.product_id
		ORDER BY lpo.created_at DESC, lpi.id`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	lpos := []models.LocalPurchaseOrder{}
	lpoIndexes := make(map[string]int)
	for rows.Next() {
		var lpo models.LocalPurchaseOrder
		var item models.LPOItem
		err := rows.Scan(
			&lpo.ID, &lpo.PRID, &lpo.SupplierID, &lpo.SupplierName, &lpo.Status,
			&lpo.ExpectedDate, &lpo.TotalAmount, &lpo.CreatedBy, &lpo.CreatedByName,
			&lpo.LPONumber, &lpo.CreatedAt, &item.ID, &item.LPOID, &item.ProductID,
			&item.ProductName, &item.Unit, &item.QuantityOrdered, &item.QuantityReceived,
			&item.UnitCost, &item.LineTotal,
		)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		index, exists := lpoIndexes[lpo.ID]
		if !exists {
			lpo.Items = []models.LPOItem{}
			lpos = append(lpos, lpo)
			index = len(lpos) - 1
			lpoIndexes[lpo.ID] = index
		}
		if item.ID != "" {
			lpos[index].Items = append(lpos[index].Items, item)
		}
	}
	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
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
		SELECT lpi.id, lpi.lpo_id, COALESCE(lpi.product_id, ''), COALESCE(lpi.item_name, p.name, ''), COALESCE(lpi.unit, p.unit, 'pcs'), lpi.quantity_ordered, lpi.quantity_received, lpi.unit_cost, lpi.line_total
		FROM lpo_items lpi
		LEFT JOIN products p ON lpi.product_id = p.id
		WHERE lpi.lpo_id = ?1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	items := []models.LPOItem{}
	for rows.Next() {
		var item models.LPOItem
		err := rows.Scan(&item.ID, &item.LPOID, &item.ProductID, &item.ProductName, &item.Unit, &item.QuantityOrdered, &item.QuantityReceived, &item.UnitCost, &item.LineTotal)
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

	audit.LogAudit(ctx, h.DB, userIDStr, "send", "local_purchase_order", id, map[string]interface{}{"status": "sent"})
	c.JSON(http.StatusOK, gin.H{"status": "sent"})
}

type receiveItemInput struct {
	LPOItemID        string `json:"lpo_item_id"`
	ProductID        string `json:"product_id"`
	ReceivedQuantity int    `json:"received_quantity" binding:"required,gt=0"`
}

type receiveGoodsRequest struct {
	Items          []receiveItemInput `json:"items" binding:"required,dive"`
	IdempotencyKey string             `json:"idempotency_key"`
	DeviceID       string             `json:"device_id"`
}

func (h *LPOHandler) ReceiveGoods(c *gin.Context) {
	h.RejectDirectReceipt(c)
}

func (h *LPOHandler) receiveGoodsLegacy(c *gin.Context) {
	id := c.Param("id")
	userID, _ := c.Get("user_id")
	userIDStr, _ := userID.(string)

	var req receiveGoodsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if len(req.Items) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "at least one LPO item is required"})
		return
	}

	ctx := context.Background()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer tx.Rollback(ctx)
	if key := strings.TrimSpace(req.IdempotencyKey); key != "" {
		var priorStatus string
		err := tx.QueryRow(ctx, `SELECT resulting_status FROM lpo_receipts WHERE idempotency_key = ?1 AND lpo_id = ?2`, key, id).Scan(&priorStatus)
		if err == nil {
			c.JSON(http.StatusOK, gin.H{"status": priorStatus, "already_processed": true})
			return
		}
		if err != sql.ErrNoRows {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not check LPO receipt idempotency"})
			return
		}
	}

	var storeID string

	var currentStatus, lpoNumber string
	err = tx.QueryRow(ctx, `SELECT status, lpo_number FROM local_purchase_orders WHERE id = ?1`, id).Scan(&currentStatus, &lpoNumber)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "LPO not found"})
		return
	}

	if currentStatus != "sent" && currentStatus != "partially_received" {
		c.JSON(http.StatusConflict, gin.H{"error": "can only receive goods against LPOs with status 'sent' or 'partially_received'"})
		return
	}

	for _, item := range req.Items {
		if item.LPOItemID == "" && item.ProductID == "" {
			c.JSON(http.StatusBadRequest, gin.H{"error": "lpo_item_id or product_id is required"})
			return
		}

		// Lock LPO line item
		var ordered, received int
		var unitCost int64
		var lpoItemID, productID string
		if item.LPOItemID != "" {
			err = tx.QueryRow(ctx, `
				SELECT id, COALESCE(product_id, ''), quantity_ordered, quantity_received, unit_cost
				FROM lpo_items WHERE lpo_id = ?1 AND id = ?2`,
				id, item.LPOItemID).Scan(&lpoItemID, &productID, &ordered, &received, &unitCost)
		} else {
			err = tx.QueryRow(ctx, `
				SELECT id, COALESCE(product_id, ''), quantity_ordered, quantity_received, unit_cost
				FROM lpo_items WHERE lpo_id = ?1 AND product_id = ?2`,
				id, item.ProductID).Scan(&lpoItemID, &productID, &ordered, &received, &unitCost)
		}
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "item not ordered in this LPO"})
			return
		}

		if received+item.ReceivedQuantity > ordered {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("cannot receive more than ordered. Ordered: %d, Received: %d, New: %d", ordered, received, item.ReceivedQuantity)})
			return
		}

		if productID != "" {
			var inspectionID string
			err = tx.QueryRow(ctx, `
				SELECT id FROM quality_inspections
				WHERE reference = ?1 AND product_id = ?2 AND status = 'passed'
					AND quantity_inspected - quantity_released >= ?3
				ORDER BY inspected_at ASC LIMIT 1`,
				lpoNumber, productID, item.ReceivedQuantity).Scan(&inspectionID)
			if errors.Is(err, sql.ErrNoRows) {
				c.JSON(http.StatusConflict, gin.H{"error": "a passed quality inspection for this LPO, product, and quantity is required before stock can be received"})
				return
			}
			if err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "could not verify quality inspection"})
				return
			}
			if _, err = tx.Exec(ctx, `
				UPDATE quality_inspections
				SET quantity_released = quantity_released + ?1
				WHERE id = ?2 AND quantity_inspected - quantity_released >= ?1`,
				item.ReceivedQuantity, inspectionID); err != nil {
				c.JSON(http.StatusConflict, gin.H{"error": "quality inspection quantity was already released"})
				return
			}
		}

		// Update lpo_items
		_, err = tx.Exec(ctx, `
			UPDATE lpo_items SET quantity_received = quantity_received + ?1
			WHERE id = ?2`,
			item.ReceivedQuantity, lpoItemID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		if productID == "" {
			continue
		}

		if storeID == "" {
			err = tx.QueryRow(ctx, `
				SELECT COALESCE(store_id, '') FROM users WHERE id = ?1 AND active = 1`,
				userIDStr).Scan(&storeID)
			if err != nil || storeID == "" {
				c.JSON(http.StatusConflict, gin.H{"error": "assign this user to a store before receiving goods"})
				return
			}
		}

		// Row-level lock stock_levels and increment
		_, err = tx.Exec(ctx, `
			INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
			VALUES (?1, ?2, ?3)
			ON CONFLICT (product_id, warehouse_id) DO UPDATE
			SET quantity_on_hand = stock_levels.quantity_on_hand + EXCLUDED.quantity_on_hand`,
			productID, storeID, item.ReceivedQuantity)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		// Aggregated products stock_qty for legacy code compatibility
		_, err = tx.Exec(ctx, `UPDATE products SET stock_qty = stock_qty + ?1, cost_cents = ?2 WHERE id = ?3`, item.ReceivedQuantity, unitCost, productID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}

		// Log stock movement
		_, err = tx.Exec(ctx, `
			INSERT INTO stock_movements (product_id, warehouse_id, movement_type, change_qty, reason, reference_type, reference_id, created_by)
			VALUES (?1, ?2, 'purchase', ?3, 'restock', 'lpo', ?4, ?5)`,
			productID, storeID, item.ReceivedQuantity, id, userIDStr)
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
	if key := strings.TrimSpace(req.IdempotencyKey); key != "" {
		if _, err := tx.Exec(ctx, `
			INSERT INTO lpo_receipts (lpo_id, idempotency_key, device_id, resulting_status)
			VALUES (?1, ?2, ?3, ?4)`, id, key, req.DeviceID, newStatus); err != nil {
			c.JSON(http.StatusConflict, gin.H{"error": "LPO receipt operation was already applied"})
			return
		}
	}

	audit.LogAuditTx(ctx, tx, userIDStr, "receive_goods", "local_purchase_order", id, map[string]interface{}{"from_status": currentStatus, "to_status": newStatus, "items_received": len(req.Items)})

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"status": newStatus})
}

func (h *LPOHandler) RejectDirectReceipt(c *gin.Context) {
	c.JSON(http.StatusConflict, gin.H{"error": "record LPO deliveries through a GRN; stock remains unavailable until quality inspection passes"})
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

	audit.LogAuditTx(ctx, tx, userIDStr, "cancel", "local_purchase_order", id, map[string]interface{}{"from_status": currentStatus, "to_status": "cancelled"})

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
		SELECT lpi.id, lpi.lpo_id, COALESCE(lpi.product_id, ''), COALESCE(lpi.item_name, p.name, ''), lpi.quantity_ordered, lpi.quantity_received, lpi.unit_cost, lpi.line_total
		FROM lpo_items lpi
		LEFT JOIN products p ON lpi.product_id = p.id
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
	err = h.DB.QueryRow(ctx, `SELECT name, COALESCE(contact, ''), COALESCE(payment_terms, ''), lead_time_days FROM suppliers WHERE id = ?1`, lpo.SupplierID).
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
		SELECT id, name, COALESCE(contact, ''), COALESCE(payment_terms, ''), lead_time_days, created_at FROM suppliers ORDER BY name`)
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

	audit.LogAudit(context.Background(), h.DB, userIDStr, "create", "supplier", id, map[string]interface{}{"name": req.Name})
	if err := notifications.NotifyRoles(c.Request.Context(), h.DB, []string{"admin", "manager", "procurement"},
		notifications.Supplier, "New supplier added", req.Name+" was added to the supplier directory.", "/procurement"); err != nil {
		log.Printf("notify supplier creation %s: %v", id, err)
	}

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
