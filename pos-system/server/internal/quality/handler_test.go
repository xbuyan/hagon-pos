package quality

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pos-server/internal/testutil"

	"github.com/gin-gonic/gin"
)

func TestPendingListsOnlyReceivedGRNsAndReturns(t *testing.T) {
	database, storeID, userID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var supplierID string
	if err := database.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('Quality Queue Supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("create supplier: %v", err)
	}
	var lpoProductID, grnProductID, returnProductID string
	for _, product := range []struct {
		sku  string
		name string
		unit string
		dest *string
	}{
		{"PENDING-LPO", "Pending LPO product", "kg", &lpoProductID},
		{"PENDING-GRN", "Pending GRN product", "pcs", &grnProductID},
		{"PENDING-RETURN", "Pending return product", "pcs", &returnProductID},
	} {
		if err := database.QueryRow(ctx, `INSERT INTO products (sku, name, unit, price_cents) VALUES (?1, ?2, ?3, 100) RETURNING id`, product.sku, product.name, product.unit).Scan(product.dest); err != nil {
			t.Fatalf("create %s product: %v", product.sku, err)
		}
	}
	var lpoID string
	if err := database.QueryRow(ctx, `
		INSERT INTO local_purchase_orders (supplier_id, status, total_amount, created_by, lpo_number)
		VALUES (?1, 'sent', 1000, ?2, 'LPO-PENDING-1') RETURNING id`, supplierID, userID).Scan(&lpoID); err != nil {
		t.Fatalf("create LPO: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO lpo_items (lpo_id, product_id, item_name, quantity_ordered, unit_cost, line_total)
		VALUES (?1, ?2, 'Pending LPO product', 5, 100, 500)`, lpoID, lpoProductID); err != nil {
		t.Fatalf("create LPO item: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO quality_inspections (reference, item_name, product_id, quantity_inspected, quantity_released, inspector, status)
		VALUES ('LPO-PENDING-1', 'Pending LPO product', ?1, 2, 0, 'QC', 'passed')`, lpoProductID); err != nil {
		t.Fatalf("add partial passed inspection: %v", err)
	}
	var grnID string
	if err := database.QueryRow(ctx, `
		INSERT INTO goods_received_notes (grn_number, idempotency_key, device_id, store_id, supplier_id, warehouse_location, total_value_cents, received_by)
		VALUES ('GRN-PENDING-1', 'pending-feed-grn', 'test-device', ?1, ?2, 'Main Warehouse', 1000, ?3)
		RETURNING id`, storeID, supplierID, userID).Scan(&grnID); err != nil {
		t.Fatalf("create GRN: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO goods_received_note_items (grn_id, product_id, product_name, product_sku, received_qty, damaged_qty, rejected_qty, free_qty, unit_cost_cents, line_total_cents)
		VALUES (?1, ?2, 'Pending GRN product', 'PENDING-GRN', 8, 1, 1, 0, 100, 800)`, grnID, grnProductID); err != nil {
		t.Fatalf("create GRN item: %v", err)
	}
	var saleID, returnID string
	if err := database.QueryRow(ctx, `
		INSERT INTO sales (receipt_no, cashier_id, store_id, subtotal_cents, total_cents, payment_method)
		VALUES ('RETURN-PENDING-1', ?1, ?2, 400, 400, 'cash') RETURNING id`, userID, storeID).Scan(&saleID); err != nil {
		t.Fatalf("create sale: %v", err)
	}
	if err := database.QueryRow(ctx, `INSERT INTO sale_returns (sale_id, returned_by, reason) VALUES (?1, ?2, 'quality queue test') RETURNING id`, saleID, userID).Scan(&returnID); err != nil {
		t.Fatalf("create return: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO sale_return_items (return_id, product_id, quantity, refund_amount_cents, quality_released_qty)
		VALUES (?1, ?2, 4, 400, 1)`, returnID, returnProductID); err != nil {
		t.Fatalf("create return item: %v", err)
	}

	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	requestContext, _ := gin.CreateTestContext(recorder)
	requestContext.Request = httptest.NewRequest(http.MethodGet, "/api/quality/pending", nil)
	(&Handler{DB: database}).Pending(requestContext)
	if recorder.Code != http.StatusOK {
		t.Fatalf("pending status=%d body=%s", recorder.Code, recorder.Body.String())
	}
	var items []PendingInspection
	if err := json.Unmarshal(recorder.Body.Bytes(), &items); err != nil {
		t.Fatalf("decode pending items: %v", err)
	}
	if len(items) != 2 {
		t.Fatalf("pending inspection items=%d, want 2: %+v", len(items), items)
	}
	quantities := map[string]int{}
	for _, item := range items {
		quantities[item.SourceType+":"+item.Reference] = item.Quantity
	}
	if quantities["GRN:GRN-PENDING-1"] != 6 || quantities["RETURN:RETURN-PENDING-1"] != 3 {
		t.Fatalf("pending inspection quantities mismatch: %+v", quantities)
	}
}

func TestInspectionIdempotencyDoesNotCreateDuplicateDecisions(t *testing.T) {
	database, storeID, userID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var productID string
	if err := database.QueryRow(ctx, `INSERT INTO products (sku, name, unit, price_cents) VALUES ('QC-IDEM-1', 'Idempotency product', 'pcs', 100) RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	var supplierID string
	if err := database.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('Idempotency supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("create supplier: %v", err)
	}
	var grnID string
	if err := database.QueryRow(ctx, `
		INSERT INTO goods_received_notes (grn_number, idempotency_key, device_id, store_id, supplier_id, warehouse_location, total_value_cents, received_by)
		VALUES ('GRN-IDEM-1', 'grn-idem-key', 'test-device', ?1, ?2, 'Main Warehouse', 200, ?3) RETURNING id`, storeID, supplierID, userID).Scan(&grnID); err != nil {
		t.Fatalf("create GRN: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO goods_received_note_items (grn_id, product_id, product_name, product_sku, received_qty, unit_cost_cents, line_total_cents)
		VALUES (?1, ?2, 'Idempotency product', 'QC-IDEM-1', 2, 100, 200)`, grnID, productID); err != nil {
		t.Fatalf("create GRN item: %v", err)
	}
	gin.SetMode(gin.TestMode)
	handler := &Handler{DB: database}
	call := func(status string) *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		requestContext, _ := gin.CreateTestContext(recorder)
		requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/quality", strings.NewReader(
			`{"reference":"GRN-IDEM-1","item_name":"Idempotency product","product_id":"`+productID+`","quantity_inspected":2,"status":"`+status+`","idempotency_key":"device:quality:once"}`,
		))
		requestContext.Set("user_id", userID)
		handler.Create(requestContext)
		return recorder
	}
	first := call("passed")
	if first.Code != http.StatusCreated {
		t.Fatalf("first inspection status=%d body=%s", first.Code, first.Body.String())
	}
	second := call("failed")
	if second.Code != http.StatusOK {
		t.Fatalf("replayed inspection status=%d body=%s", second.Code, second.Body.String())
	}
	var inspectionCount int
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM quality_inspections WHERE idempotency_key = 'device:quality:once'`).Scan(&inspectionCount); err != nil {
		t.Fatalf("count idempotent inspections: %v", err)
	}
	if inspectionCount != 1 {
		t.Fatalf("inspection count=%d, want 1", inspectionCount)
	}
}
