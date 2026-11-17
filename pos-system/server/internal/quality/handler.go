package quality

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Inspection struct {
	ID                string    `json:"id"`
	Reference         string    `json:"reference"`
	ItemName          string    `json:"item_name"`
	ProductID         string    `json:"product_id,omitempty"`
	QuantityInspected int       `json:"quantity_inspected"`
	QuantityReleased  int       `json:"quantity_released"`
	Inspector         string    `json:"inspector"`
	Status            string    `json:"status"`
	Findings          string    `json:"findings"`
	InspectedAt       time.Time `json:"inspected_at"`
}

type PendingInspection struct {
	Reference  string `json:"reference"`
	SourceType string `json:"source_type"`
	ProductID  string `json:"product_id"`
	ItemName   string `json:"item_name"`
	Quantity   int    `json:"quantity"`
	Unit       string `json:"unit"`
	Details    string `json:"details"`
}

func (h *Handler) Pending(c *gin.Context) {
	ctx := c.Request.Context()
	items := make([]PendingInspection, 0)
	queries := []string{
		`SELECT grn.grn_number, 'GRN', gri.product_id, gri.product_name,
			gri.received_qty - gri.damaged_qty - gri.rejected_qty + gri.free_qty - gri.quality_released_qty,
			COALESCE(p.unit, 'pcs'), 'Received; held from stock pending quality inspection'
		FROM goods_received_notes grn JOIN goods_received_note_items gri ON gri.grn_id = grn.id
		LEFT JOIN products p ON p.id = gri.product_id
		WHERE gri.received_qty - gri.damaged_qty - gri.rejected_qty + gri.free_qty > gri.quality_released_qty`,
		`SELECT s.receipt_no, 'RETURN', sri.product_id, COALESCE(p.name, sri.product_id),
			sri.quantity - sri.quality_released_qty, COALESCE(p.unit, 'pcs'), 'Customer return; quarantined pending quality inspection'
		FROM sale_returns sr JOIN sales s ON s.id = sr.sale_id
		JOIN sale_return_items sri ON sri.return_id = sr.id
		LEFT JOIN products p ON p.id = sri.product_id
		WHERE sri.quantity > sri.quality_released_qty`,
	}
	for _, query := range queries {
		rows, err := h.DB.Query(ctx, query)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load pending inspection items"})
			return
		}
		for rows.Next() {
			var item PendingInspection
			if err := rows.Scan(&item.Reference, &item.SourceType, &item.ProductID, &item.ItemName, &item.Quantity, &item.Unit, &item.Details); err != nil {
				rows.Close()
				c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to read pending inspection item"})
				return
			}
			if item.Quantity > 0 {
				items = append(items, item)
			}
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to read pending inspections"})
			return
		}
		rows.Close()
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `SELECT id, reference, item_name, COALESCE(product_id, ''), quantity_inspected, quantity_released, inspector, status, findings, inspected_at FROM quality_inspections ORDER BY inspected_at DESC LIMIT 200`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Inspection{}
	for rows.Next() {
		var item Inspection
		if err := rows.Scan(&item.ID, &item.Reference, &item.ItemName, &item.ProductID, &item.QuantityInspected, &item.QuantityReleased, &item.Inspector, &item.Status, &item.Findings, &item.InspectedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Reference         string `json:"reference" binding:"required"`
		ItemName          string `json:"item_name" binding:"required"`
		ProductID         string `json:"product_id"`
		QuantityInspected int    `json:"quantity_inspected" binding:"gte=0"`
		Inspector         string `json:"inspector"`
		Status            string `json:"status"`
		Findings          string `json:"findings"`
		IdempotencyKey    string `json:"idempotency_key"`
		DeviceID          string `json:"device_id"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "pending"
	}
	if req.Status == "passed" && (req.ProductID == "" || req.QuantityInspected <= 0) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "passed inspections require a product and a positive inspected quantity"})
		return
	}
	if req.Status != "pending" && req.Status != "passed" && req.Status != "failed" && req.Status != "rework" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "inspection status must be pending, passed, failed, or rework"})
		return
	}
	userIDValue, exists := c.Get("user_id")
	userID, ok := userIDValue.(string)
	if !exists || !ok || userID == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authenticated inspector is required"})
		return
	}
	ctx := c.Request.Context()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not start inspection transaction"})
		return
	}
	defer tx.Rollback(ctx)
	if key := strings.TrimSpace(req.IdempotencyKey); key != "" {
		var existing Inspection
		err := tx.QueryRow(ctx, `
			SELECT id, reference, item_name, COALESCE(product_id, ''), quantity_inspected,
				quantity_released, inspector, status, findings, inspected_at
			FROM quality_inspections WHERE idempotency_key = ?1`, key).Scan(
			&existing.ID, &existing.Reference, &existing.ItemName, &existing.ProductID,
			&existing.QuantityInspected, &existing.QuantityReleased, &existing.Inspector,
			&existing.Status, &existing.Findings, &existing.InspectedAt)
		if err == nil {
			c.JSON(http.StatusOK, existing)
			return
		}
		if err != sql.ErrNoRows {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not check inspection idempotency"})
			return
		}
	}
	if err := tx.QueryRow(ctx, `
		SELECT name FROM users WHERE id = ?1 AND active = 1`, userID).Scan(&req.Inspector); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "active inspector account not found"})
		return
	}
	var grnID, warehouseID string
	grnErr := tx.QueryRow(ctx, `
		SELECT id, store_id FROM goods_received_notes WHERE grn_number = ?1`, req.Reference).Scan(&grnID, &warehouseID)
	if grnErr != nil && !errors.Is(grnErr, sql.ErrNoRows) {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not look up pending receipt"})
		return
	}
	var returnSaleID, returnWarehouseID string
	saleErr := sql.ErrNoRows
	if errors.Is(grnErr, sql.ErrNoRows) {
		saleErr = tx.QueryRow(ctx, `
			SELECT id, COALESCE(store_id, '') FROM sales WHERE receipt_no = ?1`, req.Reference).Scan(&returnSaleID, &returnWarehouseID)
		if saleErr != nil && !errors.Is(saleErr, sql.ErrNoRows) {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not look up returned sale"})
			return
		}
	}
	if errors.Is(grnErr, sql.ErrNoRows) && errors.Is(saleErr, sql.ErrNoRows) {
		c.JSON(http.StatusNotFound, gin.H{"error": "inspection reference must identify a received GRN or customer return"})
		return
	}
	if req.Status == "passed" && grnErr == nil {
		var pendingQuantity int
		if err := tx.QueryRow(ctx, `
			SELECT COALESCE(SUM(received_qty - damaged_qty - rejected_qty + free_qty - quality_released_qty), 0)
			FROM goods_received_note_items
			WHERE grn_id = ?1 AND product_id = ?2`, grnID, req.ProductID).Scan(&pendingQuantity); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not verify pending receipt quantity"})
			return
		}
		if req.QuantityInspected > pendingQuantity {
			c.JSON(http.StatusConflict, gin.H{"error": "inspected quantity exceeds the pending accepted quantity for this GRN item"})
			return
		}
	}
	if req.Status == "passed" && errors.Is(grnErr, sql.ErrNoRows) && saleErr == nil {
		var pendingQuantity int
		if err := tx.QueryRow(ctx, `
			SELECT COALESCE(SUM(sri.quantity - sri.quality_released_qty), 0)
			FROM sale_return_items sri JOIN sale_returns sr ON sr.id = sri.return_id
			WHERE sr.sale_id = ?1 AND sri.product_id = ?2`, returnSaleID, req.ProductID).Scan(&pendingQuantity); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not verify pending return quantity"})
			return
		}
		if req.QuantityInspected > pendingQuantity {
			c.JSON(http.StatusConflict, gin.H{"error": "inspected quantity exceeds the pending returned quantity for this receipt"})
			return
		}
	}
	var item Inspection
	err = tx.QueryRow(ctx, `INSERT INTO quality_inspections (reference, item_name, product_id, quantity_inspected, inspector, status, findings, idempotency_key, device_id) VALUES (?1, ?2, NULLIF(?3, ''), ?4, ?5, ?6, ?7, NULLIF(?8, ''), ?9) RETURNING id, reference, item_name, COALESCE(product_id, ''), quantity_inspected, quantity_released, inspector, status, findings, inspected_at`, req.Reference, req.ItemName, req.ProductID, req.QuantityInspected, req.Inspector, req.Status, req.Findings, strings.TrimSpace(req.IdempotencyKey), req.DeviceID).Scan(&item.ID, &item.Reference, &item.ItemName, &item.ProductID, &item.QuantityInspected, &item.QuantityReleased, &item.Inspector, &item.Status, &item.Findings, &item.InspectedAt)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "passed" && grnErr == nil {
		type pendingGRNItem struct {
			id       string
			quantity int
			unitCost int64
		}
		rows, err := tx.Query(ctx, `
			SELECT id, received_qty - damaged_qty - rejected_qty + free_qty - quality_released_qty, unit_cost_cents
			FROM goods_received_note_items
			WHERE grn_id = ?1 AND product_id = ?2
				AND received_qty - damaged_qty - rejected_qty + free_qty > quality_released_qty
			ORDER BY rowid`, grnID, req.ProductID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load pending GRN lines"})
			return
		}
		pendingItems := make([]pendingGRNItem, 0)
		for rows.Next() {
			var pending pendingGRNItem
			if err := rows.Scan(&pending.id, &pending.quantity, &pending.unitCost); err != nil {
				rows.Close()
				c.JSON(http.StatusInternalServerError, gin.H{"error": "could not read pending GRN line"})
				return
			}
			pendingItems = append(pendingItems, pending)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not read pending GRN lines"})
			return
		}
		rows.Close()

		remaining := req.QuantityInspected
		for _, pending := range pendingItems {
			if remaining == 0 {
				break
			}
			releaseQuantity := pending.quantity
			if releaseQuantity > remaining {
				releaseQuantity = remaining
			}
			if _, err := tx.Exec(ctx, `
				UPDATE goods_received_note_items SET quality_released_qty = quality_released_qty + ?1
				WHERE id = ?2 AND received_qty - damaged_qty - rejected_qty + free_qty - quality_released_qty >= ?1`,
				releaseQuantity, pending.id); err != nil {
				c.JSON(http.StatusConflict, gin.H{"error": "pending receipt quantity changed during inspection"})
				return
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
				VALUES (?1, ?2, ?3)
				ON CONFLICT(product_id, warehouse_id) DO UPDATE
				SET quantity_on_hand = stock_levels.quantity_on_hand + excluded.quantity_on_hand`,
				req.ProductID, warehouseID, releaseQuantity); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to release inspected stock"})
				return
			}
			if _, err := tx.Exec(ctx, `UPDATE products SET stock_qty = stock_qty + ?1, cost_cents = ?2 WHERE id = ?3`,
				releaseQuantity, pending.unitCost, req.ProductID); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update released stock summary"})
				return
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO stock_movements (product_id, warehouse_id, movement_type, change_qty, reason, reference_type, reference_id, created_by)
				VALUES (?1, ?2, 'purchase', ?3, 'Quality inspection passed', 'grn', ?4, ?5)`,
				req.ProductID, warehouseID, releaseQuantity, grnID, userID); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to record inspected stock movement"})
				return
			}
			remaining -= releaseQuantity
		}
		item.QuantityReleased = req.QuantityInspected
		if _, err := tx.Exec(ctx, `UPDATE quality_inspections SET quantity_released = ?1 WHERE id = ?2`, item.QuantityReleased, item.ID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to record inspection release quantity"})
			return
		}
	} else if req.Status == "passed" && errors.Is(grnErr, sql.ErrNoRows) && saleErr == nil {
		type pendingReturnItem struct {
			id       string
			returnID string
			quantity int
		}
		rows, err := tx.Query(ctx, `
			SELECT sri.id, sri.return_id, sri.quantity - sri.quality_released_qty
			FROM sale_return_items sri JOIN sale_returns sr ON sr.id = sri.return_id
			WHERE sr.sale_id = ?1 AND sri.product_id = ?2 AND sri.quantity > sri.quality_released_qty
			ORDER BY sr.created_at, sri.id`, returnSaleID, req.ProductID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load pending returned items"})
			return
		}
		pendingItems := make([]pendingReturnItem, 0)
		for rows.Next() {
			var pending pendingReturnItem
			if err := rows.Scan(&pending.id, &pending.returnID, &pending.quantity); err != nil {
				rows.Close()
				c.JSON(http.StatusInternalServerError, gin.H{"error": "could not read pending returned item"})
				return
			}
			pendingItems = append(pendingItems, pending)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not read pending returned items"})
			return
		}
		rows.Close()

		remaining := req.QuantityInspected
		for _, pending := range pendingItems {
			if remaining == 0 {
				break
			}
			releaseQuantity := pending.quantity
			if releaseQuantity > remaining {
				releaseQuantity = remaining
			}
			if _, err := tx.Exec(ctx, `
				UPDATE sale_return_items SET quality_released_qty = quality_released_qty + ?1
				WHERE id = ?2 AND quantity - quality_released_qty >= ?1`, releaseQuantity, pending.id); err != nil {
				c.JSON(http.StatusConflict, gin.H{"error": "returned quantity changed during inspection"})
				return
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
				VALUES (?1, ?2, ?3)
				ON CONFLICT(product_id, warehouse_id) DO UPDATE
				SET quantity_on_hand = stock_levels.quantity_on_hand + excluded.quantity_on_hand`,
				req.ProductID, returnWarehouseID, releaseQuantity); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to release inspected return"})
				return
			}
			if _, err := tx.Exec(ctx, `UPDATE products SET stock_qty = stock_qty + ?1 WHERE id = ?2`, releaseQuantity, req.ProductID); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update released return stock"})
				return
			}
			if _, err := tx.Exec(ctx, `
				INSERT INTO stock_movements (product_id, warehouse_id, movement_type, change_qty, reason, reference_type, reference_id, created_by)
				VALUES (?1, ?2, 'return', ?3, 'Customer return passed quality inspection', 'sale_return', ?4, ?5)`,
				req.ProductID, returnWarehouseID, releaseQuantity, pending.returnID, userID); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to record inspected return movement"})
				return
			}
			remaining -= releaseQuantity
		}
		item.QuantityReleased = req.QuantityInspected
		if _, err := tx.Exec(ctx, `UPDATE quality_inspections SET quantity_released = ?1 WHERE id = ?2`, item.QuantityReleased, item.ID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to record return inspection release quantity"})
			return
		}
	}
	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not commit inspection release"})
		return
	}
	c.JSON(http.StatusCreated, item)
}
