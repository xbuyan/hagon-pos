package products

import (
	"context"
	"database/sql"
	"errors"
	"net/http"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"

	"pos-server/internal/audit"
	"pos-server/internal/models"
)

type ProductHandler struct {
	DB *db.DB
}

// ============================================================
// PRODUCT LIST
// ============================================================

// List gets active or all products with categories and
// aggregated stock levels.
func (h *ProductHandler) List(c *gin.Context) {
	includeInactive := c.Query("all") == "true"
	barcode := c.Query("barcode")

	query := `
		SELECT
			p.id,
			p.sku,
			p.name,
			p.category_id,
			COALESCE(cat.name, '') AS category_name,
			p.price_cents,
			p.cost_cents,
			CASE
				WHEN COUNT(sl.product_id) = 0 THEN p.stock_qty
				ELSE COALESCE(SUM(sl.quantity_on_hand), 0)
			END AS stock_qty,
			p.reorder_level,
			p.barcode,
			p.unit,
			p.active,
			p.supplier_id,
			COALESCE(sup.name, ''),
			(SELECT COALESCE(SUM(gri.received_qty - gri.damaged_qty - gri.rejected_qty + gri.free_qty - gri.quality_released_qty), 0)
			 FROM goods_received_note_items gri
			 WHERE gri.product_id = p.id
			   AND gri.received_qty - gri.damaged_qty - gri.rejected_qty + gri.free_qty > gri.quality_released_qty)
			+ (SELECT COALESCE(SUM(sri.quantity - sri.quality_released_qty), 0)
			   FROM sale_return_items sri
			   WHERE sri.product_id = p.id AND sri.quality_released_qty < sri.quantity) AS pending_inspection_qty
		FROM products p
		LEFT JOIN categories cat
			ON p.category_id = cat.id
		LEFT JOIN suppliers sup
			ON p.supplier_id = sup.id
		LEFT JOIN stock_levels sl
			ON p.id = sl.product_id
	`

	args := []interface{}{}
	argN := 1

	var conditions []string

	if !includeInactive {
		conditions = append(
			conditions,
			"p.active = TRUE",
		)
	}

	if barcode != "" {
		conditions = append(
			conditions,
			"p.barcode = ?1",
		)

		args = append(args, barcode)
		argN++
	}

	if len(conditions) > 0 {
		query += " WHERE "

		for i, condition := range conditions {
			if i > 0 {
				query += " AND "
			}

			query += condition
		}
	}

	query += `
		GROUP BY
			p.id,
			p.sku,
			p.name,
			p.category_id,
			cat.name,
			p.price_cents,
			p.cost_cents,
			p.stock_qty,
			p.reorder_level,
			p.barcode,
			p.unit,
			p.active,
			p.supplier_id,
			sup.name

		ORDER BY p.name ASC
	`

	rows, err := h.DB.Query(
		context.Background(),
		query,
		args...,
	)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	defer rows.Close()

	products := []models.Product{}

	for rows.Next() {
		var p models.Product

		if err := rows.Scan(
			&p.ID,
			&p.SKU,
			&p.Name,
			&p.CategoryID,
			&p.CategoryName,
			&p.PriceCents,
			&p.CostCents,
			&p.StockQty,
			&p.ReorderLevel,
			&p.Barcode,
			&p.Unit,
			&p.Active,
			&p.SupplierID,
			&p.SupplierName,
			&p.PendingInspectionQty,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		products = append(products, p)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, products)
}

// ============================================================
// PRODUCT REQUEST
// ============================================================

type upsertProductRequest struct {
	SKU          string  `json:"sku" binding:"required"`
	Name         string  `json:"name" binding:"required"`
	CategoryID   *string `json:"category_id"`
	PriceCents   int64   `json:"price_cents" binding:"required,min=0"`
	CostCents    int64   `json:"cost_cents"`
	StockQty     int     `json:"stock_qty"`
	ReorderLevel int     `json:"reorder_level"`
	Barcode      *string `json:"barcode"`
	Unit         string  `json:"unit"`
	SupplierID   *string `json:"supplier_id"`
}

// ============================================================
// CREATE PRODUCT
// ============================================================

func (h *ProductHandler) Create(c *gin.Context) {
	userID, exists := c.Get("user_id")

	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "user not authenticated",
		})
		return
	}

	userIDStr, ok := userID.(string)

	if !ok || userIDStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "invalid user id",
		})
		return
	}

	var req upsertProductRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	if req.Unit == "" {
		req.Unit = "pcs"
	}

	if req.StockQty < 0 {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "stock_qty cannot be negative",
		})
		return
	}
	if req.StockQty > 0 {
		c.JSON(http.StatusConflict, gin.H{
			"error": "new products cannot be created with stock; receive goods and complete quality inspection before stock release",
		})
		return
	}

	ctx := context.Background()

	tx, err := h.DB.Begin(ctx)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to start transaction: " + err.Error(),
		})
		return
	}

	defer tx.Rollback(ctx)

	// ------------------------------------------------------------
	// Create product
	// ------------------------------------------------------------

	var productID string

	err = tx.QueryRow(
		ctx,
		`
		INSERT INTO products (
			sku,
			name,
			category_id,
			price_cents,
			cost_cents,
			stock_qty,
			reorder_level,
			barcode,
			unit,
			supplier_id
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
			?10
		)
		RETURNING id
		`,
		req.SKU,
		req.Name,
		req.CategoryID,
		req.PriceCents,
		req.CostCents,
		req.StockQty,
		req.ReorderLevel,
		req.Barcode,
		req.Unit,
		req.SupplierID,
	).Scan(&productID)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	// ------------------------------------------------------------
	// Find default store
	// ------------------------------------------------------------

	var storeID string

	err = tx.QueryRow(
		ctx,
		`
		SELECT id
		FROM stores
		ORDER BY created_at
		LIMIT 1
		`,
	).Scan(&storeID)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to find default store: " + err.Error(),
		})
		return
	}

	// ------------------------------------------------------------
	// Create stock level
	// ------------------------------------------------------------

	_, err = tx.Exec(
		ctx,
		`
		INSERT INTO stock_levels (
			product_id,
			warehouse_id,
			quantity_on_hand
		)
		VALUES (?1, ?2, ?3)
		`,
		productID,
		storeID,
		req.StockQty,
	)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to create stock level: " + err.Error(),
		})
		return
	}

	// ------------------------------------------------------------
	// Record initial stock movement
	// ------------------------------------------------------------

	if req.StockQty > 0 {
		_, err = tx.Exec(
			ctx,
			`
			INSERT INTO stock_movements (
				product_id,
				warehouse_id,
				movement_type,
				change_qty,
				reason,
				created_by
			)
			VALUES (
				?1,
				?2,
				'adjustment',
				?3,
				'adjustment',
				?4
			)
			`,
			productID,
			storeID,
			req.StockQty,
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
	// Audit
	// ------------------------------------------------------------

	audit.LogAuditTx(
		ctx,
		tx,
		userIDStr,
		"create",
		"product",
		productID,
		map[string]interface{}{
			"name": req.Name,
			"sku":  req.SKU,
		},
	)

	// ------------------------------------------------------------
	// Commit
	// ------------------------------------------------------------

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to commit transaction: " + err.Error(),
		})
		return
	}

	c.JSON(http.StatusCreated, gin.H{
		"id": productID,
	})
}

// ============================================================
// UPDATE PRODUCT
// ============================================================

func (h *ProductHandler) Update(c *gin.Context) {
	id := c.Param("id")

	userID, exists := c.Get("user_id")

	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "user not authenticated",
		})
		return
	}

	userIDStr, ok := userID.(string)

	if !ok || userIDStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "invalid user id",
		})
		return
	}

	var req upsertProductRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	if req.Unit == "" {
		req.Unit = "pcs"
	}

	if req.StockQty < 0 {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "stock_qty cannot be negative",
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
	// Update product information
	//
	// Stock is NOT changed here.
	// Use AdjustStock() for inventory changes.
	// ------------------------------------------------------------

	tag, err := tx.Exec(
		ctx,
		`
		UPDATE products
		SET
			sku = ?1,
			name = ?2,
			category_id = ?3,
			price_cents = ?4,
			cost_cents = ?5,
			reorder_level = ?6,
			barcode = ?7,
			unit = ?8,
			supplier_id = ?9,
			updated_at = CURRENT_TIMESTAMP
		WHERE id = ?10
		`,
		req.SKU,
		req.Name,
		req.CategoryID,
		req.PriceCents,
		req.CostCents,
		req.ReorderLevel,
		req.Barcode,
		req.Unit,
		req.SupplierID,
		id,
	)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	if tag.RowsAffected() == 0 {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "product not found",
		})
		return
	}

	// ------------------------------------------------------------
	// Audit
	// ------------------------------------------------------------

	audit.LogAuditTx(
		ctx,
		tx,
		userIDStr,
		"update",
		"product",
		id,
		map[string]interface{}{
			"name": req.Name,
			"sku":  req.SKU,
		},
	)

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"status": "updated",
	})
}

// ============================================================
// DEACTIVATE PRODUCT
// ============================================================

func (h *ProductHandler) Deactivate(c *gin.Context) {
	id := c.Param("id")

	userID, exists := c.Get("user_id")

	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "user not authenticated",
		})
		return
	}

	userIDStr, ok := userID.(string)

	if !ok || userIDStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "invalid user id",
		})
		return
	}

	ctx := context.Background()

	tag, err := h.DB.Exec(
		ctx,
		`
		UPDATE products
		SET
			active = FALSE,
			updated_at = CURRENT_TIMESTAMP
		WHERE id = ?1
		`,
		id,
	)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	if tag.RowsAffected() == 0 {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "product not found",
		})
		return
	}

	audit.LogAudit(
		ctx,
		h.DB,
		userIDStr,
		"deactivate",
		"product",
		id,
		nil,
	)

	c.JSON(http.StatusOK, gin.H{
		"status": "deactivated",
	})
}

// ============================================================
// ADJUST STOCK
// ============================================================

func (h *ProductHandler) AdjustStock(c *gin.Context) {
	id := c.Param("id")

	userID, exists := c.Get("user_id")

	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "user not authenticated",
		})
		return
	}

	userIDStr, ok := userID.(string)

	if !ok || userIDStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "invalid user id",
		})
		return
	}

	var req struct {
		ChangeQty   int    `json:"change_qty" binding:"required"`
		Reason      string `json:"reason" binding:"required,oneof=restock adjustment"`
		WarehouseID string `json:"warehouse_id"`
	}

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
			"error": "failed to start transaction: " + err.Error(),
		})
		return
	}

	defer tx.Rollback(ctx)

	// ------------------------------------------------------------
	// Make sure product exists
	// ------------------------------------------------------------

	var productExists bool

	err = tx.QueryRow(
		ctx,
		`
		SELECT EXISTS(
			SELECT 1
			FROM products
			WHERE id = ?1
		)
		`,
		id,
	).Scan(&productExists)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	if !productExists {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "product not found",
		})
		return
	}

	// ------------------------------------------------------------
	// Determine warehouse/store
	// ------------------------------------------------------------

	var assignedStoreID, role string
	if err := tx.QueryRow(ctx, `
		SELECT COALESCE(store_id, ''), role FROM users WHERE id = ?1 AND active = 1`,
		userIDStr).Scan(&assignedStoreID, &role); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "active user not found"})
		return
	}
	warehouseID := assignedStoreID
	if req.WarehouseID != "" {
		if role != "admin" && req.WarehouseID != assignedStoreID {
			c.JSON(http.StatusForbidden, gin.H{"error": "cannot adjust stock at another store"})
			return
		}
		var storeExists bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS(SELECT 1 FROM stores WHERE id = ?1)`, req.WarehouseID).Scan(&storeExists); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to validate stock location"})
			return
		}
		if !storeExists {
			c.JSON(http.StatusBadRequest, gin.H{"error": "stock location not found"})
			return
		}
		warehouseID = req.WarehouseID
	}
	if warehouseID == "" {
		c.JSON(http.StatusConflict, gin.H{"error": "assign this user to a store before adjusting stock"})
		return
	}
	if req.ChangeQty > 0 {
		var inspectionID string
		err := tx.QueryRow(ctx, `
			SELECT id FROM quality_inspections
			WHERE product_id = ?1 AND status = 'passed'
				AND quantity_inspected - quantity_released >= ?2
			ORDER BY inspected_at ASC LIMIT 1`, id, req.ChangeQty).Scan(&inspectionID)
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusConflict, gin.H{"error": "stock addition is blocked until a quality inspection passes for this product and quantity"})
			return
		}
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not verify quality inspection"})
			return
		}
		if _, err := tx.Exec(ctx, `
			UPDATE quality_inspections SET quantity_released = quantity_released + ?1
			WHERE id = ?2 AND quantity_inspected - quantity_released >= ?1`, req.ChangeQty, inspectionID); err != nil {
			c.JSON(http.StatusConflict, gin.H{"error": "inspection quantity was already released"})
			return
		}
	}

	// ------------------------------------------------------------
	// Get current stock
	// ------------------------------------------------------------

	var currentQty int

	err = tx.QueryRow(
		ctx,
		`
		SELECT quantity_on_hand
		FROM stock_levels
		WHERE product_id = ?1
		AND warehouse_id = ?2
		`,
		id,
		warehouseID,
	).Scan(&currentQty)

	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to read current stock"})
		return
	}

	if errors.Is(err, sql.ErrNoRows) {
		// Stock level does not exist yet.
		// Only allow creation with a positive quantity.
		if req.ChangeQty < 0 {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": "cannot reduce stock because no stock level exists",
			})
			return
		}

		_, err = tx.Exec(
			ctx,
			`
			INSERT INTO stock_levels (
				product_id,
				warehouse_id,
				quantity_on_hand
			)
			VALUES (?1, ?2, ?3)
			`,
			id,
			warehouseID,
			req.ChangeQty,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		currentQty = 0
	} else {
		// --------------------------------------------------------
		// Prevent negative stock
		// --------------------------------------------------------

		newQty := currentQty + req.ChangeQty

		if newQty < 0 {
			c.JSON(http.StatusConflict, gin.H{
				"error":         "insufficient stock",
				"current_stock": currentQty,
				"change_qty":    req.ChangeQty,
			})
			return
		}

		_, err = tx.Exec(
			ctx,
			`
			UPDATE stock_levels
			SET quantity_on_hand = quantity_on_hand + ?1
			WHERE product_id = ?2
			AND warehouse_id = ?3
			`,
			req.ChangeQty,
			id,
			warehouseID,
		)

		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}
	}

	// ------------------------------------------------------------
	// Keep legacy products.stock_qty synchronized
	// ------------------------------------------------------------

	_, err = tx.Exec(
		ctx,
		`
		UPDATE products
		SET
			stock_qty = stock_qty + ?1,
			updated_at = CURRENT_TIMESTAMP
		WHERE id = ?2
		`,
		req.ChangeQty,
		id,
	)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	// ------------------------------------------------------------
	// Determine movement type
	// ------------------------------------------------------------

	movType := "adjustment"

	if req.Reason == "restock" {
		movType = "purchase"
	}

	// ------------------------------------------------------------
	// Record stock movement
	//
	// IMPORTANT:
	// The database column is change_qty, NOT quantity.
	// ------------------------------------------------------------

	_, err = tx.Exec(
		ctx,
		`
		INSERT INTO stock_movements (
			product_id,
			warehouse_id,
			movement_type,
			change_qty,
			reason,
			created_by
		)
		VALUES (
			?1,
			?2,
			?3,
			?4,
			?5,
			?6
		)
		`,
		id,
		warehouseID,
		movType,
		req.ChangeQty,
		req.Reason,
		userIDStr,
	)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to record stock movement: " + err.Error(),
		})
		return
	}

	// ------------------------------------------------------------
	// Audit
	// ------------------------------------------------------------

	audit.LogAuditTx(
		ctx,
		tx,
		userIDStr,
		"adjust_stock",
		"product",
		id,
		map[string]interface{}{
			"change":       req.ChangeQty,
			"reason":       req.Reason,
			"warehouse_id": warehouseID,
		},
	)

	// ------------------------------------------------------------
	// Commit
	// ------------------------------------------------------------

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "failed to commit transaction: " + err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"status":       "stock updated",
		"product_id":   id,
		"warehouse_id": warehouseID,
		"change_qty":   req.ChangeQty,
	})
}

// ============================================================
// CATEGORY HANDLER
// ============================================================

type CategoryHandler struct {
	DB *db.DB
}

// ============================================================
// CATEGORY LIST
// ============================================================

func (h *CategoryHandler) List(c *gin.Context) {
	rows, err := h.DB.Query(
		context.Background(),
		`
		SELECT
			id,
			name
		FROM categories
		ORDER BY name
		`,
	)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	defer rows.Close()

	categories := []models.Category{}

	for rows.Next() {
		var cat models.Category

		if err := rows.Scan(
			&cat.ID,
			&cat.Name,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		categories = append(categories, cat)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, categories)
}

// ============================================================
// CATEGORY CREATE
// ============================================================

func (h *CategoryHandler) Create(c *gin.Context) {
	userID, exists := c.Get("user_id")

	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "user not authenticated",
		})
		return
	}

	userIDStr, ok := userID.(string)

	if !ok || userIDStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "invalid user id",
		})
		return
	}

	var req struct {
		Name string `json:"name" binding:"required"`
	}

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	var id string

	err := h.DB.QueryRow(
		context.Background(),
		`
		INSERT INTO categories (name)
		VALUES (?1)
		RETURNING id
		`,
		req.Name,
	).Scan(&id)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	audit.LogAudit(
		context.Background(),
		h.DB,
		userIDStr,
		"create",
		"category",
		id,
		map[string]interface{}{
			"name": req.Name,
		},
	)

	c.JSON(http.StatusCreated, gin.H{
		"id": id,
	})
}
