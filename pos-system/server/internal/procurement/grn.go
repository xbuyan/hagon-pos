package procurement

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"time"

	"pos-server/internal/notifications"
	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type GRNHandler struct {
	DB *db.DB
}

type grnSupplierInput struct {
	Name         string `json:"name"`
	Contact      string `json:"contact"`
	PaymentTerms string `json:"payment_terms"`
	LeadTimeDays int    `json:"lead_time_days"`
}

type grnProductInput struct {
	Name         string `json:"name"`
	SKU          string `json:"sku"`
	Unit         string `json:"unit"`
	PriceCents   int64  `json:"price_cents"`
	ReorderLevel int    `json:"reorder_level"`
}

type grnItemInput struct {
	ProductID   string           `json:"product_id"`
	Product     *grnProductInput `json:"product"`
	ExpectedQty int              `json:"expected_qty"`
	ReceivedQty int              `json:"received_qty"`
	DamagedQty  int              `json:"damaged_qty"`
	RejectedQty int              `json:"rejected_qty"`
	FreeQty     int              `json:"free_qty"`
	UnitCost    int64            `json:"unit_cost_cents"`
	BatchNumber string           `json:"batch_number"`
	ExpiryDate  string           `json:"expiry_date"`
}

type createGRNRequest struct {
	IdempotencyKey string            `json:"idempotency_key" binding:"required"`
	DeviceID       string            `json:"device_id" binding:"required"`
	LPOID          string            `json:"lpo_id"`
	SupplierID     string            `json:"supplier_id"`
	Supplier       *grnSupplierInput `json:"supplier"`
	PONumber       string            `json:"po_number"`
	DeliveryNoteNo string            `json:"delivery_note_no"`
	InvoiceNo      string            `json:"supplier_invoice_no"`
	Warehouse      string            `json:"warehouse_location" binding:"required"`
	FreightCents   int64             `json:"freight_cents"`
	Notes          string            `json:"notes"`
	Items          []grnItemInput    `json:"items" binding:"required,min=1"`
}

type grnResponse struct {
	ID                 string            `json:"id"`
	GRNNumber          string            `json:"grn_number"`
	LocalTransactionID string            `json:"local_transaction_id"`
	IdempotencyKey     string            `json:"idempotency_key"`
	DeviceID           string            `json:"device_id"`
	SupplierID         string            `json:"supplier_id"`
	SupplierName       string            `json:"supplier_name"`
	PONumber           string            `json:"po_number"`
	DeliveryNoteNo     string            `json:"delivery_note_no"`
	InvoiceNo          string            `json:"supplier_invoice_no"`
	Warehouse          string            `json:"warehouse_location"`
	ReceivingDate      string            `json:"receiving_date"`
	FreightCents       int64             `json:"freight_cents"`
	OtherCostsCents    int64             `json:"other_costs_cents"`
	TotalValueCents    int64             `json:"total_value_cents"`
	Status             string            `json:"status"`
	Notes              string            `json:"notes"`
	ReceivedBy         string            `json:"received_by"`
	ReceivedByName     string            `json:"received_by_name"`
	CreatedAt          string            `json:"created_at"`
	Items              []grnItemResponse `json:"items"`
}

type grnItemResponse struct {
	ID                 string `json:"id"`
	ProductID          string `json:"product_id"`
	ProductName        string `json:"product_name"`
	Unit               string `json:"unit"`
	ExpectedQty        int    `json:"expected_qty"`
	ReceivedQty        int    `json:"received_qty"`
	DamagedQty         int    `json:"damaged_qty"`
	RejectedQty        int    `json:"rejected_qty"`
	FreeQty            int    `json:"free_qty"`
	QualityReleasedQty int    `json:"quality_released_qty"`
	UnitCostCents      int64  `json:"unit_cost_cents"`
	BatchNumber        string `json:"batch_number"`
	ExpiryDate         string `json:"expiry_date"`
	LineTotalCents     int64  `json:"line_total_cents"`
}

func (h *GRNHandler) List(c *gin.Context) {
	ctx := c.Request.Context()
	userID, ok := c.Get("user_id")
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	userIDStr, ok := userID.(string)
	if !ok || userIDStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid authenticated user"})
		return
	}
	storeID, err := h.userStoreID(ctx, userIDStr)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to resolve user's store"})
		return
	}

	rows, err := h.DB.Query(ctx, `
		SELECT grn.id, grn.grn_number, grn.idempotency_key, grn.device_id, grn.supplier_id, sup.name,
		       COALESCE(grn.po_number, ''), COALESCE(grn.delivery_note_no, ''),
		       COALESCE(grn.supplier_invoice_no, ''), grn.warehouse_location, grn.receiving_date,
		       grn.freight_cents, grn.total_value_cents, COALESCE(grn.notes, ''), grn.received_by,
		       u.name, grn.created_at
		FROM goods_received_notes grn
		JOIN suppliers sup ON sup.id = grn.supplier_id
		JOIN users u ON u.id = grn.received_by
		WHERE grn.store_id = ?1
		ORDER BY grn.receiving_date DESC, grn.created_at DESC LIMIT 200`, storeID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load GRNs"})
		return
	}

	grns := make([]grnResponse, 0)
	for rows.Next() {
		grn, scanErr := scanGRNHeader(rows)
		if scanErr != nil {
			rows.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to read GRN"})
			return
		}
		grns = append(grns, grn)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to read GRNs"})
		return
	}
	rows.Close()

	for i := range grns {
		items, err := h.loadGRNItems(ctx, grns[i].ID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load GRN items"})
			return
		}
		grns[i].Items = items
		grns[i].Status = grnQualityStatus(items)
	}
	c.JSON(http.StatusOK, grns)
}

func (h *GRNHandler) Create(c *gin.Context) {
	ctx := c.Request.Context()
	userValue, ok := c.Get("user_id")
	userID, ok := userValue.(string)
	if !ok || strings.TrimSpace(userID) == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	var req createGRNRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	req.IdempotencyKey = strings.TrimSpace(req.IdempotencyKey)
	req.DeviceID = strings.TrimSpace(req.DeviceID)
	req.Warehouse = strings.TrimSpace(req.Warehouse)
	if req.IdempotencyKey == "" || req.DeviceID == "" || req.Warehouse == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "idempotency_key, device_id, and warehouse_location are required"})
		return
	}
	if req.FreightCents < 0 || len(req.Items) == 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "freight must be non-negative and at least one item is required"})
		return
	}
	for i, item := range req.Items {
		maxInt := int(^uint(0) >> 1)
		if (item.ProductID == "") == (item.Product == nil) {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("item %d must select a catalog product or provide a new product", i+1)})
			return
		}
		if item.ExpectedQty < 0 || item.ReceivedQty < 0 || item.DamagedQty < 0 ||
			item.RejectedQty < 0 || item.FreeQty < 0 || item.UnitCost < 0 ||
			(item.ReceivedQty == 0 && item.FreeQty == 0) {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("item %d has invalid quantities or unit cost", i+1)})
			return
		}
		if item.DamagedQty > item.ReceivedQty-item.RejectedQty {
			c.JSON(http.StatusBadRequest, gin.H{
				"error": fmt.Sprintf(
					"item %d has %d damaged and %d rejected units; together they exceed the received quantity %d",
					i+1, item.DamagedQty, item.RejectedQty, item.ReceivedQty,
				),
			})
			return
		}
		acceptedBeforeFree := item.ReceivedQty - item.DamagedQty - item.RejectedQty
		if item.FreeQty > maxInt-acceptedBeforeFree ||
			(item.ReceivedQty > 0 && item.UnitCost > int64(^uint64(0)>>1)/int64(item.ReceivedQty)) {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("item %d exceeds supported quantity or cost limits", i+1)})
			return
		}
		if item.Product != nil {
			item.Product.Name = strings.TrimSpace(item.Product.Name)
			item.Product.SKU = strings.TrimSpace(item.Product.SKU)
			item.Product.Unit = strings.TrimSpace(item.Product.Unit)
			if item.Product.Name == "" || item.Product.SKU == "" || item.Product.Unit == "" ||
				item.Product.PriceCents < 0 || item.Product.ReorderLevel < 0 {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("item %d has incomplete or invalid new product details", i+1)})
				return
			}
		}
	}

	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to start GRN transaction"})
		return
	}
	defer tx.Rollback(ctx)

	var storeID string
	if err := tx.QueryRow(ctx, `SELECT COALESCE(store_id, '') FROM users WHERE id = ?1 AND active = 1`, userID).Scan(&storeID); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authenticated user is unavailable"})
		return
	}
	if storeID == "" {
		c.JSON(http.StatusConflict, gin.H{"error": "assign this user to a store before receiving stock"})
		return
	}

	var existingID string
	err = tx.QueryRow(ctx, `
		SELECT id FROM goods_received_notes WHERE idempotency_key = ?1 AND store_id = ?2`,
		req.IdempotencyKey, storeID).Scan(&existingID)
	if err == nil {
		tx.Rollback(ctx)
		grn, loadErr := h.loadGRN(ctx, existingID, storeID)
		if loadErr != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load previously saved GRN"})
			return
		}
		c.JSON(http.StatusOK, grn)
		return
	}
	if !errors.Is(err, sql.ErrNoRows) {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to check GRN idempotency"})
		return
	}

	supplierID, supplierName, err := resolveGRNSupplier(ctx, tx, req)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	type lpoReceiptLine struct {
		id               string
		productID        string
		itemName         string
		quantityOrdered  int
		quantityReceived int
		originalReceived int
	}
	var lpoID string
	var lpoLines []lpoReceiptLine
	if lpoIDValue := strings.TrimSpace(req.LPOID); lpoIDValue != "" {
		var lpoSupplierID, lpoStatus, lpoNumber string
		if err := tx.QueryRow(ctx, `
			SELECT id, lpo_number, supplier_id, status FROM local_purchase_orders WHERE id = ?1`, lpoIDValue).
			Scan(&lpoID, &lpoNumber, &lpoSupplierID, &lpoStatus); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				c.JSON(http.StatusBadRequest, gin.H{"error": "selected purchase order was not found"})
				return
			}
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load purchase order"})
			return
		}
		if strings.TrimSpace(req.PONumber) != "" && strings.TrimSpace(req.PONumber) != lpoNumber {
			c.JSON(http.StatusBadRequest, gin.H{"error": "PO number does not match the selected purchase order"})
			return
		}
		req.PONumber = lpoNumber
		if lpoSupplierID != supplierID {
			c.JSON(http.StatusBadRequest, gin.H{"error": "GRN supplier must match the selected purchase order supplier"})
			return
		}
		if lpoStatus != "sent" && lpoStatus != "partially_received" {
			c.JSON(http.StatusConflict, gin.H{"error": "goods can only be received against a sent or partially received purchase order"})
			return
		}
		rows, err := tx.Query(ctx, `
			SELECT id, COALESCE(product_id, ''), item_name, quantity_ordered, quantity_received
			FROM lpo_items WHERE lpo_id = ?1 ORDER BY rowid`, lpoID)
		if err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load purchase order lines"})
			return
		}
		for rows.Next() {
			var line lpoReceiptLine
			if err := rows.Scan(&line.id, &line.productID, &line.itemName, &line.quantityOrdered, &line.quantityReceived); err != nil {
				rows.Close()
				c.JSON(http.StatusInternalServerError, gin.H{"error": "could not read purchase order lines"})
				return
			}
			line.originalReceived = line.quantityReceived
			lpoLines = append(lpoLines, line)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not read purchase order lines"})
			return
		}
		rows.Close()
	}

	type resolvedItem struct {
		input grnItemInput
		id    string
		name  string
		sku   string
		unit  string
	}
	resolved := make([]resolvedItem, 0, len(req.Items))
	var itemsTotal int64
	for i, item := range req.Items {
		var productID, productName, sku, unit string
		if item.Product != nil {
			err = tx.QueryRow(ctx, `
				INSERT INTO products (sku, name, unit, price_cents, cost_cents, reorder_level, stock_qty)
				VALUES (?1, ?2, ?3, ?4, ?5, ?6, 0) RETURNING id, name, sku, unit`,
				item.Product.SKU, item.Product.Name, item.Product.Unit, item.Product.PriceCents,
				item.UnitCost, item.Product.ReorderLevel).Scan(&productID, &productName, &sku, &unit)
		} else {
			err = tx.QueryRow(ctx, `SELECT id, name, sku, unit FROM products WHERE id = ?1 AND active = 1`, item.ProductID).
				Scan(&productID, &productName, &sku, &unit)
		}
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("item %d references an invalid product or duplicate SKU", i+1)})
			return
		}
		lineTotal := int64(item.ReceivedQty) * item.UnitCost
		if itemsTotal > int64(^uint64(0)>>1)-lineTotal {
			c.JSON(http.StatusBadRequest, gin.H{"error": "GRN total exceeds supported amount"})
			return
		}
		itemsTotal += lineTotal
		resolved = append(resolved, resolvedItem{input: item, id: productID, name: productName, sku: sku, unit: unit})
	}
	if lpoID != "" {
		for _, item := range resolved {
			remainingToMatch := item.input.ReceivedQty
			matched := false
			for i := range lpoLines {
				line := &lpoLines[i]
				matchesProduct := line.productID != "" && line.productID == item.id
				matchesManualItem := line.productID == "" && strings.EqualFold(strings.TrimSpace(line.itemName), strings.TrimSpace(item.name))
				if !matchesProduct && !matchesManualItem {
					continue
				}
				matched = true
				if remainingToMatch == 0 {
					break
				}
				outstanding := line.quantityOrdered - line.quantityReceived
				if outstanding <= 0 {
					continue
				}
				receiving := remainingToMatch
				if receiving > outstanding {
					receiving = outstanding
				}
				line.quantityReceived += receiving
				remainingToMatch -= receiving
			}
			if !matched || remainingToMatch > 0 {
				c.JSON(http.StatusBadRequest, gin.H{"error": fmt.Sprintf("%s is not an outstanding item or exceeds the remaining purchase order quantity", item.name)})
				return
			}
		}
	}
	if itemsTotal > int64(^uint64(0)>>1)-req.FreightCents {
		c.JSON(http.StatusBadRequest, gin.H{"error": "GRN total exceeds supported amount"})
		return
	}

	var sequence int
	year := time.Now().Year()
	if err := tx.QueryRow(ctx, `
		SELECT COALESCE(MAX(CAST(substr(grn_number, 10) AS INTEGER)), 0) + 1
		FROM goods_received_notes WHERE grn_number LIKE ?1`,
		fmt.Sprintf("GRN-%d-%%", year)).Scan(&sequence); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to generate GRN number"})
		return
	}
	grnNumber := fmt.Sprintf("GRN-%d-%06d", year, sequence)
	var grnID string
	if err := tx.QueryRow(ctx, `
		INSERT INTO goods_received_notes (
			grn_number, idempotency_key, device_id, store_id, supplier_id, po_number,
			delivery_note_no, supplier_invoice_no, warehouse_location, freight_cents,
			total_value_cents, notes, received_by
		) VALUES (?1, ?2, ?3, ?4, ?5, NULLIF(?6, ''), NULLIF(?7, ''), NULLIF(?8, ''),
		          ?9, ?10, ?11, NULLIF(?12, ''), ?13)
		RETURNING id`,
		grnNumber, req.IdempotencyKey, req.DeviceID, storeID, supplierID, strings.TrimSpace(req.PONumber),
		strings.TrimSpace(req.DeliveryNoteNo), strings.TrimSpace(req.InvoiceNo), req.Warehouse,
		req.FreightCents, itemsTotal+req.FreightCents, strings.TrimSpace(req.Notes), userID).Scan(&grnID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save GRN"})
		return
	}

	for _, item := range resolved {
		input := item.input
		if _, err := tx.Exec(ctx, `
			INSERT INTO goods_received_note_items (
				grn_id, product_id, product_name, product_sku, unit, expected_qty, received_qty,
				damaged_qty, rejected_qty, free_qty, unit_cost_cents, line_total_cents,
				batch_number, expiry_date
			) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, NULLIF(?13, ''), NULLIF(?14, ''))`,
			grnID, item.id, item.name, item.sku, item.unit, input.ExpectedQty, input.ReceivedQty,
			input.DamagedQty, input.RejectedQty, input.FreeQty, input.UnitCost,
			int64(input.ReceivedQty)*input.UnitCost, strings.TrimSpace(input.BatchNumber),
			strings.TrimSpace(input.ExpiryDate)); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to save GRN item"})
			return
		}
	}
	if lpoID != "" {
		for _, line := range lpoLines {
			if line.quantityReceived == line.originalReceived {
				continue
			}
			if _, err := tx.Exec(ctx, `UPDATE lpo_items SET quantity_received = ?1 WHERE id = ?2`, line.quantityReceived, line.id); err != nil {
				c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update purchase order receipt quantities"})
				return
			}
		}
		var unreceived int
		if err := tx.QueryRow(ctx, `
			SELECT COUNT(*) FROM lpo_items WHERE lpo_id = ?1 AND quantity_received < quantity_ordered`, lpoID).Scan(&unreceived); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update purchase order status"})
			return
		}
		lpoStatus := "received"
		if unreceived > 0 {
			lpoStatus = "partially_received"
		}
		if _, err := tx.Exec(ctx, `UPDATE local_purchase_orders SET status = ?1 WHERE id = ?2`, lpoStatus, lpoID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update purchase order status"})
			return
		}
	}

	auditDiff, err := json.Marshal(map[string]interface{}{
		"grn_number": grnNumber, "supplier_id": supplierID, "supplier_name": supplierName,
		"total_value_cents": itemsTotal + req.FreightCents,
	})
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to encode GRN audit record"})
		return
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO audit_logs (actor_id, action, entity, entity_id, diff)
		VALUES (?1, 'create', 'goods_received_note', ?2, ?3)`,
		userID, grnID, string(auditDiff)); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to record GRN audit event"})
		return
	}
	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to commit GRN"})
		return
	}
	if err := notifications.NotifyRoles(ctx, h.DB, []string{"admin", "manager", "storekeeper", "procurement", "quality_control_officer"},
		notifications.Supplier, "Goods received - pending inspection",
		fmt.Sprintf("Goods from %s under GRN %s are held from stock until quality inspection passes.", supplierName, grnNumber), "/erp/quality"); err != nil {
		log.Printf("notify receipt of GRN %s: %v", grnNumber, err)
	}
	for _, item := range req.Items {
		if item.ExpiryDate == "" {
			continue
		}
		expiry, err := time.Parse("2006-01-02", item.ExpiryDate)
		if err != nil {
			log.Printf("skip expiry notification for GRN %s item %s: invalid expiry date: %v", grnNumber, item.ProductID, err)
			continue
		}
		if expiry.Before(time.Now().AddDate(0, 1, 0)) {
			productName := item.ProductID
			if item.Product != nil {
				productName = item.Product.Name
			}
			if err := notifications.NotifyRoles(ctx, h.DB, []string{"admin", "manager", "storekeeper"},
				notifications.Expiry, "Product expiry approaching",
				fmt.Sprintf("%s is due to expire on %s.", productName, expiry.Format("2006-01-02")), "/stock"); err != nil {
				log.Printf("notify expiry for GRN %s item %s: %v", grnNumber, productName, err)
			}
		}
	}
	grn, err := h.loadGRN(ctx, grnID, storeID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "GRN was saved but could not be reloaded"})
		return
	}
	c.JSON(http.StatusCreated, grn)
}

func (h *GRNHandler) userStoreID(ctx context.Context, userID string) (string, error) {
	var storeID string
	err := h.DB.QueryRow(ctx, `SELECT COALESCE(store_id, '') FROM users WHERE id = ?1 AND active = 1`, userID).Scan(&storeID)
	if err != nil {
		return "", err
	}
	if storeID == "" {
		return "", errors.New("user has no assigned store")
	}
	return storeID, nil
}

func resolveGRNSupplier(ctx context.Context, tx *db.Tx, req createGRNRequest) (string, string, error) {
	if (strings.TrimSpace(req.SupplierID) == "") == (req.Supplier == nil) {
		return "", "", errors.New("select an existing supplier or provide new supplier details")
	}
	if req.Supplier == nil {
		var name string
		if err := tx.QueryRow(ctx, `SELECT id, name FROM suppliers WHERE id = ?1`, req.SupplierID).Scan(&req.SupplierID, &name); err != nil {
			return "", "", errors.New("selected supplier was not found")
		}
		return req.SupplierID, name, nil
	}
	name := strings.TrimSpace(req.Supplier.Name)
	if name == "" || req.Supplier.LeadTimeDays < 0 {
		return "", "", errors.New("new supplier name and a non-negative lead time are required")
	}
	var id string
	err := tx.QueryRow(ctx, `
		INSERT INTO suppliers (name, contact, payment_terms, lead_time_days)
		VALUES (?1, NULLIF(?2, ''), NULLIF(?3, ''), ?4)
		RETURNING id`, name, strings.TrimSpace(req.Supplier.Contact),
		strings.TrimSpace(req.Supplier.PaymentTerms), req.Supplier.LeadTimeDays).Scan(&id)
	if err != nil {
		return "", "", errors.New("could not create supplier; check that the name is unique")
	}
	return id, name, nil
}

func (h *GRNHandler) loadGRN(ctx context.Context, id, storeID string) (grnResponse, error) {
	row := h.DB.QueryRow(ctx, `
		SELECT grn.id, grn.grn_number, grn.idempotency_key, grn.device_id, grn.supplier_id,
		       sup.name, COALESCE(grn.po_number, ''), COALESCE(grn.delivery_note_no, ''),
		       COALESCE(grn.supplier_invoice_no, ''), grn.warehouse_location, grn.receiving_date,
		       grn.freight_cents, grn.total_value_cents, COALESCE(grn.notes, ''), grn.received_by,
		       u.name, grn.created_at
		FROM goods_received_notes grn
		JOIN suppliers sup ON sup.id = grn.supplier_id
		JOIN users u ON u.id = grn.received_by
		WHERE grn.id = ?1 AND grn.store_id = ?2`, id, storeID)
	grn, err := scanGRNHeader(row)
	if err != nil {
		return grnResponse{}, err
	}
	grn.Items, err = h.loadGRNItems(ctx, grn.ID)
	if err == nil {
		grn.Status = grnQualityStatus(grn.Items)
	}
	return grn, err
}

type grnScanner interface {
	Scan(dest ...any) error
}

func scanGRNHeader(row grnScanner) (grnResponse, error) {
	var grn grnResponse
	var receivingDate, createdAt time.Time
	err := row.Scan(
		&grn.ID, &grn.GRNNumber, &grn.IdempotencyKey, &grn.DeviceID, &grn.SupplierID,
		&grn.SupplierName, &grn.PONumber, &grn.DeliveryNoteNo, &grn.InvoiceNo,
		&grn.Warehouse, &receivingDate, &grn.FreightCents, &grn.TotalValueCents,
		&grn.Notes, &grn.ReceivedBy, &grn.ReceivedByName, &createdAt,
	)
	if err != nil {
		return grnResponse{}, err
	}
	grn.LocalTransactionID = grn.GRNNumber
	grn.ReceivingDate = receivingDate.Format(time.RFC3339)
	grn.CreatedAt = createdAt.Format(time.RFC3339)
	grn.Status = "SYNCED"
	grn.Items = []grnItemResponse{}
	return grn, nil
}

func (h *GRNHandler) loadGRNItems(ctx context.Context, grnID string) ([]grnItemResponse, error) {
	rows, err := h.DB.Query(ctx, `
		SELECT id, product_id, product_name, unit, expected_qty, received_qty, damaged_qty,
		       rejected_qty, free_qty, quality_released_qty, unit_cost_cents, COALESCE(batch_number, ''),
		       COALESCE(expiry_date, ''), line_total_cents
		FROM goods_received_note_items WHERE grn_id = ?1 ORDER BY rowid`, grnID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]grnItemResponse, 0)
	for rows.Next() {
		var item grnItemResponse
		if err := rows.Scan(
			&item.ID, &item.ProductID, &item.ProductName, &item.Unit, &item.ExpectedQty, &item.ReceivedQty,
			&item.DamagedQty, &item.RejectedQty, &item.FreeQty, &item.QualityReleasedQty, &item.UnitCostCents,
			&item.BatchNumber, &item.ExpiryDate, &item.LineTotalCents,
		); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func grnQualityStatus(items []grnItemResponse) string {
	for _, item := range items {
		accepted := item.ReceivedQty - item.DamagedQty - item.RejectedQty + item.FreeQty
		if item.QualityReleasedQty < accepted {
			return "PENDING_INSPECTION"
		}
	}
	return "SYNCED"
}
