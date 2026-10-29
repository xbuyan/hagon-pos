package procurement

import (
	"context"
	"testing"

	"pos-server/internal/testutil"
)

func TestAutoSubmitLowStockCreatesApprovalPerStoreAndNotifiesAuthorities(t *testing.T) {
	database, firstStoreID, adminID := testutil.NewTestDatabase(t)
	ctx := context.Background()

	var secondStoreID string
	if err := database.QueryRow(ctx, `
		INSERT INTO stores (name, location) VALUES ('Second Store', 'Nairobi')
		RETURNING id`).Scan(&secondStoreID); err != nil {
		t.Fatalf("create second store: %v", err)
	}

	for _, role := range []string{"manager", "procurement"} {
		if _, err := database.Exec(ctx, `
			INSERT INTO users (name, email, password_hash, role, role_id, store_id)
			VALUES (?1, ?2, 'hash', ?3, (SELECT id FROM roles WHERE name = ?3), ?4)`,
			role, role+"@example.test", role, firstStoreID,
		); err != nil {
			t.Fatalf("create %s user: %v", role, err)
		}
	}

	var productID string
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, price_cents, cost_cents, stock_qty, reorder_level)
		VALUES ('LOW-001', 'Low Stock Product', 1000, 400, 0, 5)
		RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	for _, storeID := range []string{firstStoreID, secondStoreID} {
		if _, err := database.Exec(ctx, `
			INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
			VALUES (?1, ?2, 1)`, productID, storeID); err != nil {
			t.Fatalf("create stock level for store %s: %v", storeID, err)
		}
	}

	handler := &RequisitionHandler{DB: database}
	if err := handler.AutoSubmitLowStock(ctx, adminID); err != nil {
		t.Fatalf("first low-stock scan: %v", err)
	}

	var requisitionCount, pendingCount, itemCount, notificationCount int
	if err := database.QueryRow(ctx, `
		SELECT COUNT(*), SUM(status = 'pending_approval')
		FROM purchase_requisitions`).Scan(&requisitionCount, &pendingCount); err != nil {
		t.Fatalf("count requisitions: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM purchase_requisition_items`).Scan(&itemCount); err != nil {
		t.Fatalf("count requisition items: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM notifications`).Scan(&notificationCount); err != nil {
		t.Fatalf("count notifications: %v", err)
	}
	if requisitionCount != 2 || pendingCount != 2 || itemCount != 2 || notificationCount != 6 {
		t.Fatalf("requisitions=%d pending=%d items=%d notifications=%d; want 2, 2, 2, 6",
			requisitionCount, pendingCount, itemCount, notificationCount)
	}

	var storeCount int
	if err := database.QueryRow(ctx, `
		SELECT COUNT(DISTINCT store_id) FROM purchase_requisitions`).Scan(&storeCount); err != nil {
		t.Fatalf("count requisition stores: %v", err)
	}
	if storeCount != 2 {
		t.Fatalf("requisition stores=%d; want one per low-stock store", storeCount)
	}

	if _, err := database.Exec(ctx, `UPDATE purchase_requisitions SET status = 'approved'`); err != nil {
		t.Fatalf("approve generated requisitions: %v", err)
	}
	if err := handler.AutoSubmitLowStock(ctx, adminID); err != nil {
		t.Fatalf("second low-stock scan: %v", err)
	}
	if err := database.QueryRow(ctx, `
		SELECT COUNT(*) FROM purchase_requisitions`).Scan(&requisitionCount); err != nil {
		t.Fatalf("recount requisitions: %v", err)
	}
	if requisitionCount != 2 {
		t.Fatalf("second scan created duplicate requisitions: count=%d", requisitionCount)
	}
}
