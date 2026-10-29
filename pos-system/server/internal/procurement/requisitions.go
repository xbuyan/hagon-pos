package procurement

import (
	"context"
	"fmt"
	"log"
	"net/http"

	"github.com/gin-gonic/gin"
	"pos-server/internal/audit"
	"pos-server/internal/models"
	"pos-server/internal/notifications"
	"pos-server/internal/platform/database"
)

type RequisitionHandler struct {
	DB *db.DB
}

type prItemInput struct {
	ProductID         string `json:"product_id" binding:"required"`
	QuantityRequested int    `json:"quantity_requested" binding:"required,gt=0"`
	EstimatedUnitCost int64  `json:"estimated_unit_cost" binding:"required,min=0"`
}

type createPRRequest struct {
	StoreID string        `json:"store_id" binding:"required"`
	Notes   string        `json:"notes"`
	Items   []prItemInput `json:"items" binding:"required,dive"`
}

// Create drafts a new purchase requisition
func (h *RequisitionHandler) Create(c *gin.Context) {
	userID, _ := c.Get("user_id")
	userIDStr, _ := userID.(string)

	var req createPRRequest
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

	var prID string
	err = tx.QueryRow(ctx, `
		INSERT INTO purchase_requisitions (requested_by, store_id, status, notes)
		VALUES (?1, ?2, 'draft', ?3)
		RETURNING id`,
		userIDStr, req.StoreID, req.Notes,
	).Scan(&prID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	for _, item := range req.Items {
		_, err = tx.Exec(ctx, `
			INSERT INTO purchase_requisition_items (pr_id, product_id, quantity_requested, estimated_unit_cost)
			VALUES (?1, ?2, ?3, ?4)`,
			prID, item.ProductID, item.QuantityRequested, item.EstimatedUnitCost)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
	}

	audit.LogAuditTx(ctx, tx, userIDStr, "create", "purchase_requisition", prID, map[string]interface{}{"status": "draft", "item_count": len(req.Items)})

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusCreated, gin.H{"id": prID, "status": "draft"})
}

// List retrieves all requisitions
func (h *RequisitionHandler) List(c *gin.Context) {
	status := c.Query("status")
	query := `
		SELECT pr.id, pr.requested_by, u.name as requested_by_name, pr.store_id, s.name as store_name, pr.status, pr.notes, pr.created_at
		FROM purchase_requisitions pr
		JOIN users u ON pr.requested_by = u.id
		JOIN stores s ON pr.store_id = s.id
	`
	args := []interface{}{}
	if status != "" {
		query += " WHERE pr.status = ?1"
		args = append(args, status)
	}
	query += " ORDER BY pr.created_at DESC"

	rows, err := h.DB.Query(context.Background(), query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	prs := []models.PurchaseRequisition{}
	for rows.Next() {
		var pr models.PurchaseRequisition
		err := rows.Scan(&pr.ID, &pr.RequestedBy, &pr.RequestedByName, &pr.StoreID, &pr.StoreName, &pr.Status, &pr.Notes, &pr.CreatedAt)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		prs = append(prs, pr)
	}

	c.JSON(http.StatusOK, prs)
}

// Get retrieves a single requisition with items
func (h *RequisitionHandler) Get(c *gin.Context) {
	id := c.Param("id")
	ctx := context.Background()

	var pr models.PurchaseRequisition
	err := h.DB.QueryRow(ctx, `
		SELECT pr.id, pr.requested_by, u.name as requested_by_name, pr.store_id, s.name as store_name, pr.status, pr.notes, pr.created_at
		FROM purchase_requisitions pr
		JOIN users u ON pr.requested_by = u.id
		JOIN stores s ON pr.store_id = s.id
		WHERE pr.id = ?1`, id,
	).Scan(&pr.ID, &pr.RequestedBy, &pr.RequestedByName, &pr.StoreID, &pr.StoreName, &pr.Status, &pr.Notes, &pr.CreatedAt)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "requisition not found"})
		return
	}

	rows, err := h.DB.Query(ctx, `
		SELECT pri.id, pri.pr_id, pri.product_id, p.name as product_name, pri.quantity_requested, pri.estimated_unit_cost
		FROM purchase_requisition_items pri
		JOIN products p ON pri.product_id = p.id
		WHERE pri.pr_id = ?1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	items := []models.PurchaseRequisitionItem{}
	for rows.Next() {
		var item models.PurchaseRequisitionItem
		err := rows.Scan(&item.ID, &item.PRID, &item.ProductID, &item.ProductName, &item.QuantityRequested, &item.EstimatedUnitCost)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	pr.Items = items

	c.JSON(http.StatusOK, pr)
}

// Update updates a draft requisition
func (h *RequisitionHandler) Update(c *gin.Context) {
	id := c.Param("id")
	userID, _ := c.Get("user_id")
	userIDStr, _ := userID.(string)

	var req createPRRequest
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

	var status string
	err = tx.QueryRow(ctx, `SELECT status FROM purchase_requisitions WHERE id = ?1`, id).Scan(&status)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "requisition not found"})
		return
	}

	if status != "draft" {
		c.JSON(http.StatusConflict, gin.H{"error": "can only edit requisitions in draft status"})
		return
	}

	_, err = tx.Exec(ctx, `
		UPDATE purchase_requisitions
		SET store_id = ?1, notes = ?2, created_at = CURRENT_TIMESTAMP
		WHERE id = ?3`,
		req.StoreID, req.Notes, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	// Recreate items
	_, err = tx.Exec(ctx, `DELETE FROM purchase_requisition_items WHERE pr_id = ?1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	for _, item := range req.Items {
		_, err = tx.Exec(ctx, `
			INSERT INTO purchase_requisition_items (pr_id, product_id, quantity_requested, estimated_unit_cost)
			VALUES (?1, ?2, ?3, ?4)`,
			id, item.ProductID, item.QuantityRequested, item.EstimatedUnitCost)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
	}

	audit.LogAuditTx(ctx, tx, userIDStr, "update", "purchase_requisition", id, map[string]interface{}{"note": "updated items and store in draft"})

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"status": "updated"})
}

// TransitionWorkflow handles state machine transitions for requisitions
func (h *RequisitionHandler) TransitionWorkflow(c *gin.Context) {
	id := c.Param("id")
	action := c.Param("action") // submit, approve, reject
	userID, _ := c.Get("user_id")
	userIDStr, _ := userID.(string)

	ctx := context.Background()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer tx.Rollback(ctx)

	var currentStatus, requesterID string
	err = tx.QueryRow(ctx, `SELECT status, requested_by FROM purchase_requisitions WHERE id = ?1`, id).Scan(&currentStatus, &requesterID)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "requisition not found"})
		return
	}

	var nextStatus string
	switch action {
	case "submit":
		if currentStatus != "draft" {
			c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("cannot submit from status %s", currentStatus)})
			return
		}
		nextStatus = "pending_approval"
	case "approve":
		if currentStatus != "pending_approval" {
			c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("cannot approve from status %s", currentStatus)})
			return
		}
		nextStatus = "approved"
	case "reject":
		if currentStatus != "pending_approval" {
			c.JSON(http.StatusConflict, gin.H{"error": fmt.Sprintf("cannot reject from status %s", currentStatus)})
			return
		}
		nextStatus = "rejected"
	default:
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid action"})
		return
	}

	_, err = tx.Exec(ctx, `UPDATE purchase_requisitions SET status = ?1 WHERE id = ?2`, nextStatus, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	audit.LogAuditTx(ctx, tx, userIDStr, action, "purchase_requisition", id, map[string]interface{}{"from_status": currentStatus, "to_status": nextStatus})

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if action == "submit" {
		if err := notifications.NotifyRoles(ctx, h.DB, []string{"admin", "manager"},
			notifications.PurchaseApproval, "Purchase request needs approval",
			fmt.Sprintf("Requisition %s was submitted for review.", id), "/procurement"); err != nil {
			log.Printf("notify submitted requisition %s: %v", id, err)
		}
	} else if err := notifications.NotifyUser(ctx, h.DB, requesterID,
		notifications.PurchaseApproval, "Purchase request "+nextStatus,
		fmt.Sprintf("Your requisition %s was %s.", id, nextStatus), "/procurement"); err != nil {
		log.Printf("notify requester for requisition %s: %v", id, err)
	}

	c.JSON(http.StatusOK, gin.H{"status": nextStatus})
}

// AutoSubmitLowStock submits one approval-ready requisition per store for products below reorder levels.
func (h *RequisitionHandler) AutoSubmitLowStock(ctx context.Context, adminUserID string) error {
	stores, err := h.DB.Query(ctx, `SELECT id FROM stores ORDER BY created_at, id`)
	if err != nil {
		return err
	}
	var storeIDs []string
	for stores.Next() {
		var storeID string
		if err := stores.Scan(&storeID); err != nil {
			stores.Close()
			return err
		}
		storeIDs = append(storeIDs, storeID)
	}
	if err := stores.Err(); err != nil {
		stores.Close()
		return err
	}
	if err := stores.Close(); err != nil {
		return err
	}

	type draftItem struct {
		productID         string
		qtyNeeded         int
		estimatedUnitCost int64
	}
	for _, storeID := range storeIDs {
		rows, err := h.DB.Query(ctx, `
			SELECT p.id, p.cost_cents, COALESCE(sl.quantity_on_hand, 0), p.reorder_level
			FROM products p
			LEFT JOIN stock_levels sl ON p.id = sl.product_id AND sl.warehouse_id = ?1
			WHERE p.active = TRUE AND COALESCE(sl.quantity_on_hand, 0) <= p.reorder_level
			AND NOT EXISTS (
				SELECT 1
				FROM purchase_requisitions pr
				JOIN purchase_requisition_items pri ON pr.id = pri.pr_id
				WHERE pr.store_id = ?1
				AND (
					pr.status != 'converted_to_lpo'
					OR EXISTS (
						SELECT 1 FROM local_purchase_orders lpo
						WHERE lpo.pr_id = pr.id
						AND lpo.status IN ('draft', 'sent', 'partially_received')
					)
				)
				AND pri.product_id = p.id
			)
		`, storeID)
		if err != nil {
			return err
		}
		var items []draftItem
		for rows.Next() {
			var id string
			var cost int64
			var qty, reorder int
			if err := rows.Scan(&id, &cost, &qty, &reorder); err != nil {
				rows.Close()
				return err
			}
			suggestedQty := reorder*2 - qty
			if suggestedQty <= 0 {
				suggestedQty = 5
			}
			items = append(items, draftItem{productID: id, qtyNeeded: suggestedQty, estimatedUnitCost: cost})
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return err
		}
		if err := rows.Close(); err != nil {
			return err
		}

		if len(items) == 0 {
			continue
		}

		tx, err := h.DB.Begin(ctx)
		if err != nil {
			return err
		}

		var prID string
		err = tx.QueryRow(ctx, `
			INSERT INTO purchase_requisitions (requested_by, store_id, status, notes)
			VALUES (?1, ?2, 'pending_approval', 'Auto-submitted for approval due to low stock')
			RETURNING id`,
			adminUserID, storeID,
		).Scan(&prID)
		if err != nil {
			_ = tx.Rollback(ctx)
			return err
		}

		for _, it := range items {
			_, err = tx.Exec(ctx, `
				INSERT INTO purchase_requisition_items (pr_id, product_id, quantity_requested, estimated_unit_cost)
				VALUES (?1, ?2, ?3, ?4)`,
				prID, it.productID, it.qtyNeeded, it.estimatedUnitCost)
			if err != nil {
				_ = tx.Rollback(ctx)
				return err
			}
		}

		audit.LogAuditTx(ctx, tx, adminUserID, "auto_submit", "purchase_requisition", prID, map[string]interface{}{"status": "pending_approval", "item_count": len(items), "store_id": storeID})

		if err := tx.Commit(ctx); err != nil {
			return err
		}
		if err := notifications.NotifyRoles(ctx, h.DB, []string{"admin", "manager", "procurement"},
			notifications.PurchaseApproval, "Low-stock order needs approval",
			fmt.Sprintf("Requisition %s for %d product(s) at store %s was automatically submitted for approval.", prID, len(items), storeID),
			"/procurement"); err != nil {
			log.Printf("notify low-stock requisition %s: %v", prID, err)
		}
	}
	return nil
}
