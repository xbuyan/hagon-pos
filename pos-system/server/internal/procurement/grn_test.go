package procurement

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pos-server/internal/quality"
	"pos-server/internal/testutil"

	"github.com/gin-gonic/gin"
)

func newGRNTestHandler(t *testing.T) (*GRNHandler, string, string) {
	database, storeID, userID := testutil.NewTestDatabase(t)
	return &GRNHandler{DB: database}, storeID, userID
}

func invokeGRNCreate(handler *GRNHandler, userID string, payload []byte) *httptest.ResponseRecorder {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodPost, "/api/grns", bytes.NewReader(payload))
	context.Request.Header.Set("Content-Type", "application/json")
	context.Set("user_id", userID)
	handler.Create(context)
	return recorder
}

func invokeGRNList(handler *GRNHandler, userID string) *httptest.ResponseRecorder {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodGet, "/api/grns", nil)
	context.Set("user_id", userID)
	handler.List(context)
	return recorder
}

func TestCreateGRNWithManualSupplierAndProductIsAtomicAndIdempotent(t *testing.T) {
	handler, _, userID := newGRNTestHandler(t)
	payload := []byte(`{
		"idempotency_key":"device-test-grn-001",
		"device_id":"device-test",
		"supplier":{"name":"Fresh Supplier","contact":"","payment_terms":"","lead_time_days":4},
		"warehouse_location":"Main Warehouse",
		"freight_cents":125,
		"items":[{
			"product":{"name":"Manual Product","sku":"MANUAL-001","unit":"box","price_cents":900,"reorder_level":3},
			"expected_qty":10,"received_qty":8,"damaged_qty":1,"rejected_qty":1,"free_qty":2,
			"unit_cost_cents":250,"batch_number":"BATCH-A","expiry_date":"2027-12-31"
		}]
	}`)

	first := invokeGRNCreate(handler, userID, payload)
	if first.Code != http.StatusCreated {
		t.Fatalf("first create status=%d body=%s", first.Code, first.Body.String())
	}
	var created grnResponse
	if err := json.Unmarshal(first.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode created GRN: %v", err)
	}
	if created.Status != "PENDING_INSPECTION" || created.SupplierName != "Fresh Supplier" ||
		created.TotalValueCents != 2125 || len(created.Items) != 1 {
		t.Fatalf("unexpected created GRN: %+v", created)
	}
	item := created.Items[0]
	if item.ProductName != "Manual Product" || item.LineTotalCents != 2000 {
		t.Fatalf("unexpected GRN item: %+v", item)
	}
	listed := invokeGRNList(handler, userID)
	if listed.Code != http.StatusOK {
		t.Fatalf("list status=%d body=%s", listed.Code, listed.Body.String())
	}
	var listedGRNs []grnResponse
	if err := json.Unmarshal(listed.Body.Bytes(), &listedGRNs); err != nil {
		t.Fatalf("decode GRN list: %v", err)
	}
	if len(listedGRNs) != 1 || listedGRNs[0].ID != created.ID || len(listedGRNs[0].Items) != 1 {
		t.Fatalf("unexpected GRN list response: %+v", listedGRNs)
	}
	suppliersResponse := httptest.NewRecorder()
	suppliersContext, _ := gin.CreateTestContext(suppliersResponse)
	(&LPOHandler{DB: handler.DB}).ListSuppliers(suppliersContext)
	if suppliersResponse.Code != http.StatusOK {
		t.Fatalf("list suppliers status=%d body=%s", suppliersResponse.Code, suppliersResponse.Body.String())
	}

	var stockLevel, stockSummary, movementCount int
	ctx := context.Background()
	if err := handler.DB.QueryRow(ctx, `SELECT COALESCE((SELECT quantity_on_hand FROM stock_levels WHERE product_id = ?1), 0)`, item.ProductID).Scan(&stockLevel); err != nil {
		t.Fatalf("read stock level: %v", err)
	}
	if err := handler.DB.QueryRow(ctx, `SELECT stock_qty FROM products WHERE id = ?1`, item.ProductID).Scan(&stockSummary); err != nil {
		t.Fatalf("read product stock summary: %v", err)
	}
	if err := handler.DB.QueryRow(ctx, `SELECT COUNT(*) FROM stock_movements WHERE reference_id = ?1`, created.ID).Scan(&movementCount); err != nil {
		t.Fatalf("count stock movements: %v", err)
	}
	if stockLevel != 0 || stockSummary != 0 || movementCount != 0 {
		t.Fatalf("pending GRN changed saleable inventory: store=%d summary=%d movements=%d; want 0, 0, 0", stockLevel, stockSummary, movementCount)
	}
	inspectionRecorder := httptest.NewRecorder()
	inspectionContext, _ := gin.CreateTestContext(inspectionRecorder)
	inspectionContext.Request = httptest.NewRequest(http.MethodPost, "/api/quality", strings.NewReader(
		`{"reference":"`+created.GRNNumber+`","item_name":"Manual Product","product_id":"`+item.ProductID+`","quantity_inspected":8,"status":"passed"}`,
	))
	inspectionContext.Set("user_id", userID)
	(&quality.Handler{DB: handler.DB}).Create(inspectionContext)
	if inspectionRecorder.Code != http.StatusCreated {
		t.Fatalf("passed GRN inspection status=%d body=%s", inspectionRecorder.Code, inspectionRecorder.Body.String())
	}
	if err := handler.DB.QueryRow(ctx, `SELECT quantity_on_hand FROM stock_levels WHERE product_id = ?1`, item.ProductID).Scan(&stockLevel); err != nil {
		t.Fatalf("read released stock level: %v", err)
	}
	if err := handler.DB.QueryRow(ctx, `SELECT stock_qty FROM products WHERE id = ?1`, item.ProductID).Scan(&stockSummary); err != nil {
		t.Fatalf("read released product stock summary: %v", err)
	}
	if err := handler.DB.QueryRow(ctx, `SELECT COUNT(*) FROM stock_movements WHERE reference_id = ?1`, created.ID).Scan(&movementCount); err != nil {
		t.Fatalf("count released stock movements: %v", err)
	}
	if stockLevel != 8 || stockSummary != 8 || movementCount != 1 {
		t.Fatalf("inspection release side effects: store=%d summary=%d movements=%d; want 8, 8, 1", stockLevel, stockSummary, movementCount)
	}

	retry := invokeGRNCreate(handler, userID, payload)
	if retry.Code != http.StatusOK {
		t.Fatalf("retry status=%d body=%s", retry.Code, retry.Body.String())
	}
	if err := handler.DB.QueryRow(ctx, `SELECT quantity_on_hand FROM stock_levels WHERE product_id = ?1`, item.ProductID).Scan(&stockLevel); err != nil {
		t.Fatalf("read stock after retry: %v", err)
	}
	if err := handler.DB.QueryRow(ctx, `SELECT COUNT(*) FROM goods_received_notes`).Scan(&movementCount); err != nil {
		t.Fatalf("count GRNs after retry: %v", err)
	}
	if stockLevel != 8 || movementCount != 1 {
		t.Fatalf("retry duplicated inventory effects: stock=%d GRNs=%d", stockLevel, movementCount)
	}
}

func TestCreateGRNExistingSupplierAndProduct(t *testing.T) {
	handler, _, userID := newGRNTestHandler(t)
	ctx := context.Background()
	var supplierID, productID string
	if err := handler.DB.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('Existing Supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("create supplier fixture: %v", err)
	}
	if err := handler.DB.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents)
		VALUES ('EXIST-001', 'Existing Product', 'each', 1000) RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product fixture: %v", err)
	}
	payload, err := json.Marshal(map[string]any{
		"idempotency_key":    "existing-records-key",
		"device_id":          "device-test",
		"supplier_id":        supplierID,
		"warehouse_location": "Main Warehouse",
		"items": []any{map[string]any{
			"product_id": productID, "expected_qty": 2, "received_qty": 3,
			"unit_cost_cents": 500,
		}},
	})
	if err != nil {
		t.Fatalf("encode payload: %v", err)
	}
	recorder := invokeGRNCreate(handler, userID, payload)
	if recorder.Code != http.StatusCreated {
		t.Fatalf("create status=%d body=%s", recorder.Code, recorder.Body.String())
	}
	var stock int
	if err := handler.DB.QueryRow(ctx, `SELECT COALESCE((SELECT quantity_on_hand FROM stock_levels WHERE product_id = ?1), 0)`, productID).Scan(&stock); err != nil {
		t.Fatalf("read stock: %v", err)
	}
	if stock != 0 {
		t.Fatalf("uninspected GRN stock=%d, want 0", stock)
	}
}

func TestCreateGRNLinkedLPOUpdatesReceiptWithoutReleasingStock(t *testing.T) {
	handler, _, userID := newGRNTestHandler(t)
	ctx := context.Background()
	var supplierID, productID, lpoID, lpoItemID string
	if err := handler.DB.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('Linked PO Supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("create supplier: %v", err)
	}
	if err := handler.DB.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, cost_cents)
		VALUES ('LINK-001', 'Linked PO Product', 'each', 800, 400) RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	if err := handler.DB.QueryRow(ctx, `
		INSERT INTO local_purchase_orders (supplier_id, status, expected_date, total_amount, created_by, lpo_number)
		VALUES (?1, 'sent', '2026-10-29', 2400, ?2, 'LPO-2026-LINK-001') RETURNING id`, supplierID, userID).Scan(&lpoID); err != nil {
		t.Fatalf("create LPO: %v", err)
	}
	if err := handler.DB.QueryRow(ctx, `
		INSERT INTO lpo_items (lpo_id, product_id, item_name, quantity_ordered, unit_cost, line_total)
		VALUES (?1, ?2, 'Linked PO Product', 6, 400, 2400) RETURNING id`, lpoID, productID).Scan(&lpoItemID); err != nil {
		t.Fatalf("create LPO item: %v", err)
	}

	payload, err := json.Marshal(map[string]any{
		"idempotency_key":    "linked-po-grn-key",
		"device_id":          "device-test",
		"lpo_id":             lpoID,
		"supplier_id":        supplierID,
		"po_number":          "LPO-2026-LINK-001",
		"warehouse_location": "Main Warehouse",
		"items": []any{map[string]any{
			"product_id": productID, "expected_qty": 6, "received_qty": 3,
			"unit_cost_cents": 400,
		}},
	})
	if err != nil {
		t.Fatalf("encode GRN: %v", err)
	}
	recorder := invokeGRNCreate(handler, userID, payload)
	if recorder.Code != http.StatusCreated {
		t.Fatalf("create linked GRN status=%d body=%s", recorder.Code, recorder.Body.String())
	}
	var created grnResponse
	if err := json.Unmarshal(recorder.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode linked GRN: %v", err)
	}
	var lpoStatus string
	var receivedQty, stockQty int
	if err := handler.DB.QueryRow(ctx, `SELECT status FROM local_purchase_orders WHERE id = ?1`, lpoID).Scan(&lpoStatus); err != nil {
		t.Fatalf("read LPO status: %v", err)
	}
	if err := handler.DB.QueryRow(ctx, `SELECT quantity_received FROM lpo_items WHERE id = ?1`, lpoItemID).Scan(&receivedQty); err != nil {
		t.Fatalf("read LPO receipt quantity: %v", err)
	}
	if err := handler.DB.QueryRow(ctx, `SELECT COALESCE((SELECT quantity_on_hand FROM stock_levels WHERE product_id = ?1), 0)`, productID).Scan(&stockQty); err != nil {
		t.Fatalf("read stock before inspection: %v", err)
	}
	if lpoStatus != "partially_received" || receivedQty != 3 || stockQty != 0 {
		t.Fatalf("unexpected pending receipt state: status=%s received=%d stock=%d", lpoStatus, receivedQty, stockQty)
	}

	inspectionRecorder := httptest.NewRecorder()
	inspectionContext, _ := gin.CreateTestContext(inspectionRecorder)
	inspectionContext.Request = httptest.NewRequest(http.MethodPost, "/api/quality", strings.NewReader(
		`{"reference":"`+created.GRNNumber+`","item_name":"Linked PO Product","product_id":"`+productID+`","quantity_inspected":3,"status":"passed"}`,
	))
	inspectionContext.Set("user_id", userID)
	(&quality.Handler{DB: handler.DB}).Create(inspectionContext)
	if inspectionRecorder.Code != http.StatusCreated {
		t.Fatalf("quality inspection status=%d body=%s", inspectionRecorder.Code, inspectionRecorder.Body.String())
	}
	if err := handler.DB.QueryRow(ctx, `SELECT quantity_on_hand FROM stock_levels WHERE product_id = ?1`, productID).Scan(&stockQty); err != nil {
		t.Fatalf("read stock after inspection: %v", err)
	}
	if stockQty != 3 {
		t.Fatalf("released stock=%d, want 3", stockQty)
	}
}

func TestCreateGRNRejectsInvalidQuantitiesWithoutWriting(t *testing.T) {
	handler, _, userID := newGRNTestHandler(t)
	payload := []byte(`{
		"idempotency_key":"invalid-grn-key",
		"device_id":"device-test",
		"supplier":{"name":"Invalid Supplier"},
		"warehouse_location":"Main Warehouse",
		"items":[{
			"product":{"name":"Invalid Product","sku":"INVALID-001","unit":"each","price_cents":500},
			"received_qty":2,"damaged_qty":2,"rejected_qty":1,"unit_cost_cents":100
		}]
	}`)
	recorder := invokeGRNCreate(handler, userID, payload)
	if recorder.Code != http.StatusBadRequest {
		t.Fatalf("status=%d body=%s, want 400", recorder.Code, recorder.Body.String())
	}
	if !strings.Contains(recorder.Body.String(), "2 damaged and 1 rejected units; together they exceed the received quantity 2") {
		t.Fatalf("invalid quantity response is unclear: %s", recorder.Body.String())
	}
	var supplierCount, productCount, grnCount int
	ctx := context.Background()
	_ = handler.DB.QueryRow(ctx, `SELECT COUNT(*) FROM suppliers WHERE name = 'Invalid Supplier'`).Scan(&supplierCount)
	_ = handler.DB.QueryRow(ctx, `SELECT COUNT(*) FROM products WHERE sku = 'INVALID-001'`).Scan(&productCount)
	_ = handler.DB.QueryRow(ctx, `SELECT COUNT(*) FROM goods_received_notes`).Scan(&grnCount)
	if supplierCount != 0 || productCount != 0 || grnCount != 0 {
		t.Fatalf("invalid GRN wrote records: suppliers=%d products=%d GRNs=%d", supplierCount, productCount, grnCount)
	}
}
