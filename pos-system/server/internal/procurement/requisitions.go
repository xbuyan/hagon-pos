package procurement

import (
	"context"
	"fmt"
	"log"
	"net/http"
	"sort"
	"time"

	"github.com/gin-gonic/gin"
	"pos-server/internal/audit"
	"pos-server/internal/models"
	"pos-server/internal/notifications"
	"pos-server/internal/platform/database"
)

type RequisitionHandler struct {
	DB *db.DB
}

type lowStockItem struct {
	productID  string
	supplierID string
	stockQty   int
	unitCost   int64
	leadDays   int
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

// AutoSubmitLowStock records supplier orders for mapped products below 50 kg.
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

	for _, storeID := range storeIDs {
		rows, err := h.DB.Query(ctx, `
			SELECT p.id, COALESCE(p.supplier_id, ''), COALESCE(sl.quantity_on_hand, p.stock_qty, 0),
				p.cost_cents, COALESCE(sup.lead_time_days, 0)
			FROM products p
			LEFT JOIN stock_levels sl ON p.id = sl.product_id AND sl.warehouse_id = ?1
			LEFT JOIN suppliers sup ON p.supplier_id = sup.id
			WHERE p.active = TRUE AND LOWER(TRIM(p.unit)) = 'kg'
			AND COALESCE(sl.quantity_on_hand, p.stock_qty, 0) < 50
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
			ORDER BY p.supplier_id, p.id
		`, storeID)
		if err != nil {
			return err
		}
		itemsBySupplier := make(map[string][]lowStockItem)
		for rows.Next() {
			var item lowStockItem
			if err := rows.Scan(&item.productID, &item.supplierID, &item.stockQty, &item.unitCost, &item.leadDays); err != nil {
				rows.Close()
				return err
			}
			itemsBySupplier[item.supplierID] = append(itemsBySupplier[item.supplierID], item)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return err
		}
		if err := rows.Close(); err != nil {
			return err
		}

		supplierIDs := make([]string, 0, len(itemsBySupplier))
		for supplierID := range itemsBySupplier {
			supplierIDs = append(supplierIDs, supplierID)
		}
		sort.Strings(supplierIDs)
		for _, supplierID := range supplierIDs {
			items := itemsBySupplier[supplierID]
			tx, err := h.DB.Begin(ctx)
			if err != nil {
				return err
			}

			status := "pending_approval"
			notes := "Low stock below 50 kg; supplier assignment required before ordering."
			if supplierID != "" {
				status = "converted_to_lpo"
				notes = "Automatically ordered after stock fell below 50 kg."
			}
			var prID string
			err = tx.QueryRow(ctx, `
				INSERT INTO purchase_requisitions (requested_by, store_id, status, notes)
				VALUES (?1, ?2, ?3, ?4)
				RETURNING id`,
				adminUserID, storeID, status, notes,
			).Scan(&prID)
			if err != nil {
				_ = tx.Rollback(ctx)
				return err
			}

			var total int64
			for _, item := range items {
				orderQty := 50 - item.stockQty
				if orderQty < 1 {
					orderQty = 1
				}
				_, err = tx.Exec(ctx, `
					INSERT INTO purchase_requisition_items (pr_id, product_id, quantity_requested, estimated_unit_cost)
					VALUES (?1, ?2, ?3, ?4)`,
					prID, item.productID, orderQty, item.unitCost)
				if err != nil {
					_ = tx.Rollback(ctx)
					return err
				}
				total += int64(orderQty) * item.unitCost
			}
			audit.LogAuditTx(ctx, tx, adminUserID, "auto_submit", "purchase_requisition", prID,
				map[string]interface{}{"status": status, "item_count": len(items), "store_id": storeID})

			lpoNumber := ""
			if supplierID != "" {
				var sequence int
				year := time.Now().Year()
				if err := tx.QueryRow(ctx, `
					SELECT COALESCE(MAX(CAST(substr(lpo_number, 10) AS INTEGER)), 0) + 1
					FROM local_purchase_orders WHERE lpo_number LIKE ?1`,
					fmt.Sprintf("LPO-%d-%%", year)).Scan(&sequence); err != nil {
					_ = tx.Rollback(ctx)
					return err
				}
				lpoNumber = fmt.Sprintf("LPO-%d-%04d", year, sequence)
				expectedDate := time.Now().AddDate(0, 0, maxSupplierLeadTime(items)).Format("2006-01-02")
				var lpoID string
				if err := tx.QueryRow(ctx, `
					INSERT INTO local_purchase_orders (pr_id, supplier_id, status, expected_date, total_amount, created_by, lpo_number)
					VALUES (?1, ?2, 'sent', ?3, ?4, ?5, ?6)
					RETURNING id`, prID, supplierID, expectedDate, total, adminUserID, lpoNumber).Scan(&lpoID); err != nil {
					_ = tx.Rollback(ctx)
					return err
				}
				for _, item := range items {
					orderQty := 50 - item.stockQty
					if orderQty < 1 {
						orderQty = 1
					}
					lineTotal := int64(orderQty) * item.unitCost
					if _, err := tx.Exec(ctx, `
						INSERT INTO lpo_items (lpo_id, product_id, item_name, unit, quantity_ordered, quantity_received, unit_cost, line_total)
						SELECT ?1, p.id, p.name, p.unit, ?2, 0, ?3, ?4 FROM products p WHERE p.id = ?5`,
						lpoID, orderQty, item.unitCost, lineTotal, item.productID); err != nil {
						_ = tx.Rollback(ctx)
						return err
					}
				}
				audit.LogAuditTx(ctx, tx, adminUserID, "auto_send", "local_purchase_order", lpoID,
					map[string]interface{}{"lpo_number": lpoNumber, "status": "sent", "supplier_id": supplierID})
			}

			if err := tx.Commit(ctx); err != nil {
				return err
			}
			roles := []string{"admin", "manager", "procurement", "cashier", "quality_control_officer"}
			title := "Low-stock order needs supplier follow-up"
			message := fmt.Sprintf("Requisition %s for %d product(s) at store %s needs a supplier assigned; map a supplier before ordering.", prID, len(items), storeID)
			category := notifications.PurchaseApproval
			if supplierID != "" {
				title = "Low-stock order recorded"
				message = fmt.Sprintf("LPO %s for %d product(s) at store %s is marked sent in the system. Contact the supplier to confirm receipt and follow up; no external message was sent.", lpoNumber, len(items), storeID)
				category = notifications.Supplier
			}
			if err := notifications.NotifyRoles(ctx, h.DB, roles, category, title, message, "/procurement"); err != nil {
				log.Printf("notify low-stock order %s: %v", lpoNumber, err)
			}
		}
	}
	return nil
}

func maxSupplierLeadTime(items []lowStockItem) int {
	maxDays := 0
	for _, item := range items {
		if item.leadDays > maxDays {
			maxDays = item.leadDays
		}
	}
	return maxDays
}
