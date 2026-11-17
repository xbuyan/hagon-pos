package procurement

import (
	"context"
	"testing"

	"pos-server/internal/testutil"
)

func TestAutoSubmitLowStockOrdersMappedKilogramProductsAndNotifiesRoles(t *testing.T) {
	database, firstStoreID, adminID := testutil.NewTestDatabase(t)
	ctx := context.Background()

	var secondStoreID string
	if err := database.QueryRow(ctx, `
		INSERT INTO stores (name, location) VALUES ('Second Store', 'Nairobi')
		RETURNING id`).Scan(&secondStoreID); err != nil {
		t.Fatalf("create second store: %v", err)
	}

	for _, role := range []string{"manager", "procurement", "cashier", "quality_control_officer"} {
		storedRole := role
		if role == "quality_control_officer" {
			storedRole = "storekeeper"
		}
		if _, err := database.Exec(ctx, `
			INSERT INTO users (name, email, password_hash, role, role_id, store_id)
			VALUES (?1, ?2, 'hash', ?3, (SELECT id FROM roles WHERE name = ?4), ?5)`,
			role, role+"@example.test", storedRole, role, firstStoreID,
		); err != nil {
			t.Fatalf("create %s user: %v", role, err)
		}
	}

	var supplierID string
	if err := database.QueryRow(ctx, `
		INSERT INTO suppliers (name, lead_time_days) VALUES ('Mapped Supplier', 4)
		RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("create supplier: %v", err)
	}

	var productID, boundaryProductID, unmappedProductID, nonKgProductID string
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, cost_cents, stock_qty, reorder_level, supplier_id)
		VALUES ('LOW-001', 'Low Stock Product', 'kg', 1000, 400, 0, 5, ?1)
		RETURNING id`, supplierID).Scan(&productID); err != nil {
		t.Fatalf("create low-stock product: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, cost_cents, stock_qty)
		VALUES ('BOUNDARY-001', 'Threshold Product', 'kg', 1000, 400, 0)
		RETURNING id`).Scan(&boundaryProductID); err != nil {
		t.Fatalf("create threshold product: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, cost_cents, stock_qty)
		VALUES ('UNMAPPED-001', 'Unmapped Product', 'kg', 1000, 400, 0)
		RETURNING id`).Scan(&unmappedProductID); err != nil {
		t.Fatalf("create unmapped product: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, cost_cents, stock_qty, reorder_level)
		VALUES ('PCS-LOW-001', 'Low Stock Each Product', 'pcs', 1000, 400, 0, 100)
		RETURNING id`).Scan(&nonKgProductID); err != nil {
		t.Fatalf("create non-kg product: %v", err)
	}
	for _, storeID := range []string{firstStoreID, secondStoreID} {
		if _, err := database.Exec(ctx, `
			INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
			VALUES (?1, ?2, 49), (?3, ?2, 50)`, productID, storeID, boundaryProductID); err != nil {
			t.Fatalf("create mapped stock levels for store %s: %v", storeID, err)
		}
		if _, err := database.Exec(ctx, `
			INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
			VALUES (?1, ?2, 49)`, unmappedProductID, storeID); err != nil {
			t.Fatalf("create unmapped stock level for store %s: %v", storeID, err)
		}
		if _, err := database.Exec(ctx, `
			INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
			VALUES (?1, ?2, 1)`, nonKgProductID, storeID); err != nil {
			t.Fatalf("create non-kg stock level for store %s: %v", storeID, err)
		}
	}

	handler := &RequisitionHandler{DB: database}
	if err := handler.AutoSubmitLowStock(ctx, adminID); err != nil {
		t.Fatalf("first low-stock scan: %v", err)
	}

	var requisitionCount, pendingCount, convertedCount, itemCount, notificationCount int
	if err := database.QueryRow(ctx, `
		SELECT COUNT(*), SUM(status = 'pending_approval'), SUM(status = 'converted_to_lpo')
		FROM purchase_requisitions`).Scan(&requisitionCount, &pendingCount, &convertedCount); err != nil {
		t.Fatalf("count requisitions: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM purchase_requisition_items`).Scan(&itemCount); err != nil {
		t.Fatalf("count requisition items: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM notifications`).Scan(&notificationCount); err != nil {
		t.Fatalf("count notifications: %v", err)
	}
	var lpoCount, sentCount int
	if err := database.QueryRow(ctx, `SELECT COUNT(*), SUM(status = 'sent') FROM local_purchase_orders`).Scan(&lpoCount, &sentCount); err != nil {
		t.Fatalf("count purchase orders: %v", err)
	}
	if requisitionCount != 4 || pendingCount != 2 || convertedCount != 2 ||
		itemCount != 4 || notificationCount != 20 || lpoCount != 2 || sentCount != 2 {
		t.Fatalf("requisitions=%d pending=%d converted=%d items=%d notifications=%d lpos=%d sent=%d; want 4, 2, 2, 4, 20, 2, 2",
			requisitionCount, pendingCount, convertedCount, itemCount, notificationCount, lpoCount, sentCount)
	}

	var storeCount int
	if err := database.QueryRow(ctx, `
		SELECT COUNT(DISTINCT store_id) FROM purchase_requisitions WHERE status = 'converted_to_lpo'`).Scan(&storeCount); err != nil {
		t.Fatalf("count requisition stores: %v", err)
	}
	if storeCount != 2 {
		t.Fatalf("ordered requisition stores=%d; want one per low-stock store", storeCount)
	}

	var orderedQty int
	if err := database.QueryRow(ctx, `
		SELECT quantity_ordered FROM lpo_items WHERE product_id = ?1 LIMIT 1`, productID).Scan(&orderedQty); err != nil {
		t.Fatalf("read generated order quantity: %v", err)
	}
	if orderedQty != 1 {
		t.Fatalf("generated quantity=%d; want 1 kg to reach 50 kg", orderedQty)
	}
	var missingSupplierNotifications int
	if err := database.QueryRow(ctx, `
		SELECT COUNT(*) FROM notifications
		WHERE title = 'Low-stock order needs supplier follow-up'`).Scan(&missingSupplierNotifications); err != nil {
		t.Fatalf("count unmapped supplier notifications: %v", err)
	}
	if missingSupplierNotifications != 10 {
		t.Fatalf("unmapped supplier notifications=%d; want 10 role notifications", missingSupplierNotifications)
	}
	if err := handler.AutoSubmitLowStock(ctx, adminID); err != nil {
		t.Fatalf("repeat low-stock scan: %v", err)
	}
	if err := database.QueryRow(ctx, `
		SELECT COUNT(*) FROM purchase_requisitions`).Scan(&requisitionCount); err != nil {
		t.Fatalf("recount requisitions after repeat scan: %v", err)
	}
	if requisitionCount != 4 {
		t.Fatalf("second scan created duplicate requisitions: count=%d", requisitionCount)
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM local_purchase_orders`).Scan(&lpoCount); err != nil {
		t.Fatalf("recount orders after repeat scan: %v", err)
	}
	if lpoCount != 2 {
		t.Fatalf("repeat scan created duplicate orders: count=%d", lpoCount)
	}
}
