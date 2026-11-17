package procurement

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"

	platformdb "pos-server/internal/platform/database"
	"pos-server/internal/quality"

	"github.com/gin-gonic/gin"
)

func TestCreateLPOWithManualSupplierPersistsSupplierAndOrderTogether(t *testing.T) {
	database := newManualLPOTestDB(t)
	ctx := context.Background()
	var storeID string
	if err := database.QueryRow(ctx, `SELECT id FROM stores LIMIT 1`).Scan(&storeID); err != nil {
		t.Fatalf("load store: %v", err)
	}
	var userID string
	if err := database.QueryRow(ctx, `
		INSERT INTO users (id, name, email, password_hash, role, role_id, store_id, status, active)
		VALUES ('manual-supplier-user', 'Manual Supplier Admin', 'manual-supplier@example.com', 'hash', 'admin',
			(SELECT id FROM roles WHERE name = 'admin'), ?1, 'active', TRUE)
		RETURNING id`,
		storeID,
	).Scan(&userID); err != nil {
		t.Fatalf("insert LPO user: %v", err)
	}

	gin.SetMode(gin.TestMode)
	handler := &LPOHandler{DB: database}
	body := `{"supplier":{"name":"Ad hoc supplier","contact":"orders@example.com","payment_terms":"Net 15","lead_time_days":4},"expected_date":"2026-10-01","items":[{"product_name":"One-off service","quantity_ordered":2,"unit_cost":125}]}`
	response := httptest.NewRecorder()
	requestContext, _ := gin.CreateTestContext(response)
	requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/lpos", strings.NewReader(body))
	requestContext.Set("user_id", userID)
	handler.Create(requestContext)
	if response.Code != http.StatusCreated {
		t.Fatalf("create LPO status = %d, want %d: %s", response.Code, http.StatusCreated, response.Body.String())
	}
	var created struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(response.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode LPO response: %v", err)
	}

	var supplierID, supplierName, contact, terms, lpoSupplierID string
	var leadTime int
	if err := database.QueryRow(ctx, `
		SELECT id, name, contact, payment_terms, lead_time_days
		FROM suppliers WHERE name = 'Ad hoc supplier'`,
	).Scan(&supplierID, &supplierName, &contact, &terms, &leadTime); err != nil {
		t.Fatalf("read manual supplier: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT supplier_id FROM local_purchase_orders WHERE id = ?1`, created.ID).Scan(&lpoSupplierID); err != nil {
		t.Fatalf("read LPO supplier: %v", err)
	}
	if supplierName != "Ad hoc supplier" || contact != "orders@example.com" ||
		terms != "Net 15" || leadTime != 4 || supplierID != lpoSupplierID {
		t.Fatalf("manual supplier data mismatch: id=%q name=%q contact=%q terms=%q lead=%d LPO supplier=%q",
			supplierID, supplierName, contact, terms, leadTime, lpoSupplierID)
	}
}

func TestCreateLPORequiresApprovedRequisition(t *testing.T) {
	database := newManualLPOTestDB(t)
	ctx := context.Background()
	var storeID string
	if err := database.QueryRow(ctx, `SELECT id FROM stores LIMIT 1`).Scan(&storeID); err != nil {
		t.Fatalf("load store: %v", err)
	}
	var userID, supplierID, requisitionID string
	if err := database.QueryRow(ctx, `
		INSERT INTO users (name, email, password_hash, role, role_id, store_id)
		VALUES ('Procurement User', 'procurement-approval@example.test', 'hash', 'admin',
			(SELECT id FROM roles WHERE name = 'admin'), ?1)
		RETURNING id`, storeID).Scan(&userID); err != nil {
		t.Fatalf("create user: %v", err)
	}
	if err := database.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('Approval Supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("create supplier: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO purchase_requisitions (requested_by, store_id, status, notes)
		VALUES (?1, ?2, 'pending_approval', 'automated low-stock test')
		RETURNING id`, userID, storeID).Scan(&requisitionID); err != nil {
		t.Fatalf("create pending requisition: %v", err)
	}

	gin.SetMode(gin.TestMode)
	handler := &LPOHandler{DB: database}
	body := `{"pr_id":"` + requisitionID + `","supplier_id":"` + supplierID + `","expected_date":"2026-10-30","items":[{"product_name":"Test item","quantity_ordered":1,"unit_cost":100}]}`
	response := httptest.NewRecorder()
	requestContext, _ := gin.CreateTestContext(response)
	requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/lpos", strings.NewReader(body))
	requestContext.Set("user_id", userID)
	handler.Create(requestContext)
	if response.Code != http.StatusConflict {
		t.Fatalf("create LPO status=%d body=%s; want %d", response.Code, response.Body.String(), http.StatusConflict)
	}

	var orderCount int
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM local_purchase_orders`).Scan(&orderCount); err != nil {
		t.Fatalf("count LPOs: %v", err)
	}
	if orderCount != 0 {
		t.Fatalf("unapproved requisition created %d LPOs; want 0", orderCount)
	}
}

func TestCreateLPOFromApprovedRequisitionConvertsRequisition(t *testing.T) {
	database := newManualLPOTestDB(t)
	ctx := context.Background()
	var storeID string
	if err := database.QueryRow(ctx, `SELECT id FROM stores LIMIT 1`).Scan(&storeID); err != nil {
		t.Fatalf("load store: %v", err)
	}
	var userID, supplierID, productID, requisitionID string
	if err := database.QueryRow(ctx, `
		INSERT INTO users (name, email, password_hash, role, role_id, store_id)
		VALUES ('Procurement User', 'approved-requisition@example.test', 'hash', 'admin',
			(SELECT id FROM roles WHERE name = 'admin'), ?1)
		RETURNING id`, storeID).Scan(&userID); err != nil {
		t.Fatalf("create user: %v", err)
	}
	if err := database.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('Approved Supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("create supplier: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, price_cents, cost_cents, stock_qty)
		VALUES ('APPROVED-001', 'Approved Product', 1000, 250, 0)
		RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO purchase_requisitions (requested_by, store_id, status, notes)
		VALUES (?1, ?2, 'approved', 'approved low-stock test')
		RETURNING id`, userID, storeID).Scan(&requisitionID); err != nil {
		t.Fatalf("create approved requisition: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO purchase_requisition_items (pr_id, product_id, quantity_requested, estimated_unit_cost)
		VALUES (?1, ?2, 3, 250)`, requisitionID, productID); err != nil {
		t.Fatalf("create requisition item: %v", err)
	}

	gin.SetMode(gin.TestMode)
	handler := &LPOHandler{DB: database}
	body := `{"pr_id":"` + requisitionID + `","supplier_id":"` + supplierID + `","expected_date":"2026-10-30","items":[{"product_id":"` + productID + `","quantity_ordered":3,"unit_cost":250}]}`
	response := httptest.NewRecorder()
	requestContext, _ := gin.CreateTestContext(response)
	requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/lpos", strings.NewReader(body))
	requestContext.Set("user_id", userID)
	handler.Create(requestContext)
	if response.Code != http.StatusCreated {
		t.Fatalf("create LPO status=%d body=%s; want %d", response.Code, response.Body.String(), http.StatusCreated)
	}

	var requisitionStatus string
	if err := database.QueryRow(ctx, `SELECT status FROM purchase_requisitions WHERE id = ?1`, requisitionID).Scan(&requisitionStatus); err != nil {
		t.Fatalf("read requisition status: %v", err)
	}
	if requisitionStatus != "converted_to_lpo" {
		t.Fatalf("requisition status=%q; want converted_to_lpo", requisitionStatus)
	}

	var quantity int
	var unitCost int64
	if err := database.QueryRow(ctx, `
		SELECT quantity_ordered, unit_cost FROM lpo_items
		WHERE lpo_id = (SELECT id FROM local_purchase_orders WHERE pr_id = ?1)`, requisitionID).
		Scan(&quantity, &unitCost); err != nil {
		t.Fatalf("read created LPO item: %v", err)
	}
	if quantity != 3 || unitCost != 250 {
		t.Fatalf("LPO item quantity=%d unit_cost=%d; want 3 and 250", quantity, unitCost)
	}
}

func TestManualLPOItemsCanBePartiallyReceivedWithoutChangingStock(t *testing.T) {
	database := newManualLPOTestDB(t)
	ctx := context.Background()

	var storeID string
	if err := database.QueryRow(ctx, `SELECT id FROM stores LIMIT 1`).Scan(&storeID); err != nil {
		t.Fatalf("load store: %v", err)
	}
	var userID string
	if err := database.QueryRow(ctx, `
		INSERT INTO users (id, name, email, password_hash, role, role_id, store_id, status, active)
		VALUES ('manual-lpo-user', 'Manual LPO Admin', 'manual-lpo@example.com', 'hash', 'admin',
			(SELECT id FROM roles WHERE name = 'admin'), ?1, 'active', TRUE)
		RETURNING id`,
		storeID,
	).Scan(&userID); err != nil {
		t.Fatalf("insert LPO user: %v", err)
	}
	var supplierID string
	if err := database.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('One-off supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("insert supplier: %v", err)
	}

	gin.SetMode(gin.TestMode)
	handler := &LPOHandler{DB: database}
	createBody := `{"supplier_id":"` + supplierID + `","expected_date":"2026-10-01","items":[{"product_name":"One-off delivery fee","quantity_ordered":2,"unit_cost":350}]}`
	createResponse := httptest.NewRecorder()
	createContext, _ := gin.CreateTestContext(createResponse)
	createContext.Request = httptest.NewRequest(http.MethodPost, "/api/lpos", strings.NewReader(createBody))
	createContext.Set("user_id", userID)
	handler.Create(createContext)
	if createResponse.Code != http.StatusCreated {
		t.Fatalf("create LPO status = %d, want %d: %s", createResponse.Code, http.StatusCreated, createResponse.Body.String())
	}
	var created struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(createResponse.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode create response: %v", err)
	}

	var itemID, productID, itemName string
	if err := database.QueryRow(ctx, `
		SELECT id, COALESCE(product_id, ''), item_name
		FROM lpo_items WHERE lpo_id = ?1`,
		created.ID,
	).Scan(&itemID, &productID, &itemName); err != nil {
		t.Fatalf("read manual LPO item: %v", err)
	}
	if productID != "" || itemName != "One-off delivery fee" {
		t.Fatalf("manual LPO item = product %q, name %q", productID, itemName)
	}
	listResponse := httptest.NewRecorder()
	listContext, _ := gin.CreateTestContext(listResponse)
	listContext.Request = httptest.NewRequest(http.MethodGet, "/api/lpos", nil)
	handler.List(listContext)
	if listResponse.Code != http.StatusOK {
		t.Fatalf("list LPO status = %d, want %d: %s", listResponse.Code, http.StatusOK, listResponse.Body.String())
	}
	var listed []struct {
		ID    string `json:"id"`
		Items []struct {
			ProductName string `json:"product_name"`
		} `json:"items"`
	}
	if err := json.Unmarshal(listResponse.Body.Bytes(), &listed); err != nil {
		t.Fatalf("decode LPO list: %v", err)
	}
	if len(listed) != 1 || listed[0].ID != created.ID ||
		len(listed[0].Items) != 1 || listed[0].Items[0].ProductName != "One-off delivery fee" {
		t.Fatalf("listed LPO does not contain its manual item: %+v", listed)
	}
	if _, err := database.Exec(ctx, `UPDATE local_purchase_orders SET status = 'sent' WHERE id = ?1`, created.ID); err != nil {
		t.Fatalf("mark LPO sent: %v", err)
	}

	for range 2 {
		body := `{"items":[{"lpo_item_id":"` + itemID + `","received_quantity":1}]}`
		response := httptest.NewRecorder()
		requestContext, _ := gin.CreateTestContext(response)
		requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/lpos/"+created.ID+"/receive", strings.NewReader(body))
		requestContext.Params = gin.Params{{Key: "id", Value: created.ID}}
		requestContext.Set("user_id", userID)
		handler.ReceiveGoods(requestContext)
		if response.Code != http.StatusConflict {
			t.Fatalf("direct LPO receipt status = %d, want %d: %s", response.Code, http.StatusConflict, response.Body.String())
		}
	}

	if err := platformdb.RunMigrations(database); err != nil {
		t.Fatalf("repeat migrations without losing LPO receipt data: %v", err)
	}
	var received, movementCount int
	if err := database.QueryRow(ctx, `SELECT quantity_received FROM lpo_items WHERE id = ?1`, itemID).Scan(&received); err != nil {
		t.Fatalf("read received quantity: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM stock_movements WHERE reference_id = ?1`, created.ID).Scan(&movementCount); err != nil {
		t.Fatalf("count stock movements: %v", err)
	}
	if received != 0 || movementCount != 0 {
		t.Fatalf("direct LPO receipt changed stock flow: received=%d, stock movements=%d; want 0 and 0", received, movementCount)
	}
}

func TestLPOReceiptMustUseGRNAndCannotInspectBeforeReceipt(t *testing.T) {
	database := newManualLPOTestDB(t)
	ctx := context.Background()
	var storeID string
	if err := database.QueryRow(ctx, `SELECT id FROM stores LIMIT 1`).Scan(&storeID); err != nil {
		t.Fatalf("load store: %v", err)
	}
	var userID string
	if err := database.QueryRow(ctx, `
		INSERT INTO users (id, name, email, password_hash, role, role_id, store_id, status, active)
		VALUES ('lpo-quality-user', 'LPO Quality User', 'lpo-quality@example.com', 'hash', 'admin',
			(SELECT id FROM roles WHERE name = 'admin'), ?1, 'active', TRUE)
		RETURNING id`, storeID).Scan(&userID); err != nil {
		t.Fatalf("insert LPO user: %v", err)
	}
	var supplierID string
	if err := database.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('Quality Supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("insert supplier: %v", err)
	}
	var productID string
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, cost_cents, stock_qty)
		VALUES ('QC-001', 'Inspection-gated product', 'each', 500, 300, 0)
		RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("insert product: %v", err)
	}
	const lpoNumber = "LPO-2026-QC-001"
	var lpoID, lpoItemID string
	if err := database.QueryRow(ctx, `
		INSERT INTO local_purchase_orders (supplier_id, status, expected_date, total_amount, created_by, lpo_number)
		VALUES (?1, 'sent', '2026-10-01', 1800, ?2, ?3) RETURNING id`, supplierID, userID, lpoNumber).Scan(&lpoID); err != nil {
		t.Fatalf("insert LPO: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO lpo_items (lpo_id, product_id, item_name, quantity_ordered, quantity_received, unit_cost, line_total)
		VALUES (?1, ?2, 'Inspection-gated product', 6, 0, 300, 1800) RETURNING id`, lpoID, productID).Scan(&lpoItemID); err != nil {
		t.Fatalf("insert LPO item: %v", err)
	}

	gin.SetMode(gin.TestMode)
	handler := &LPOHandler{DB: database}
	receive := func() *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		requestContext, _ := gin.CreateTestContext(recorder)
		requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/lpos/"+lpoID+"/receive", strings.NewReader(`{"items":[{"lpo_item_id":"`+lpoItemID+`","received_quantity":3}]}`))
		requestContext.Params = gin.Params{{Key: "id", Value: lpoID}}
		requestContext.Set("user_id", userID)
		handler.ReceiveGoods(requestContext)
		return recorder
	}

	response := receive()
	if response.Code != http.StatusConflict {
		t.Fatalf("uninspected receipt status=%d body=%s, want %d", response.Code, response.Body.String(), http.StatusConflict)
	}
	var stockQty, receivedQty, stockRows, movements int
	if err := database.QueryRow(ctx, `SELECT stock_qty FROM products WHERE id = ?1`, productID).Scan(&stockQty); err != nil {
		t.Fatalf("read product stock after blocked receipt: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT quantity_received FROM lpo_items WHERE id = ?1`, lpoItemID).Scan(&receivedQty); err != nil {
		t.Fatalf("read LPO received quantity after blocked receipt: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM stock_levels WHERE product_id = ?1`, productID).Scan(&stockRows); err != nil {
		t.Fatalf("count stock levels: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM stock_movements WHERE reference_id = ?1`, lpoID).Scan(&movements); err != nil {
		t.Fatalf("count stock movements: %v", err)
	}
	if stockQty != 0 || receivedQty != 0 || stockRows != 0 || movements != 0 {
		t.Fatalf("blocked LPO changed inventory: stock=%d received=%d stock rows=%d movements=%d", stockQty, receivedQty, stockRows, movements)
	}

	inspectionResponse := httptest.NewRecorder()
	inspectionContext, _ := gin.CreateTestContext(inspectionResponse)
	inspectionContext.Request = httptest.NewRequest(http.MethodPost, "/api/quality", strings.NewReader(
		`{"reference":"`+lpoNumber+`","item_name":"Inspection-gated product","product_id":"`+productID+`","quantity_inspected":3,"status":"passed"}`,
	))
	inspectionContext.Set("user_id", userID)
	(&quality.Handler{DB: database}).Create(inspectionContext)
	if inspectionResponse.Code != http.StatusNotFound {
		t.Fatalf("inspection against unreceived LPO status=%d body=%s, want %d", inspectionResponse.Code, inspectionResponse.Body.String(), http.StatusNotFound)
	}
	response = receive()
	if response.Code != http.StatusConflict {
		t.Fatalf("direct LPO receipt status=%d body=%s, want %d", response.Code, response.Body.String(), http.StatusConflict)
	}
	if err := database.QueryRow(ctx, `SELECT stock_qty FROM products WHERE id = ?1`, productID).Scan(&stockQty); err != nil {
		t.Fatalf("read product stock after rejected direct receipt: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT quantity_received FROM lpo_items WHERE id = ?1`, lpoItemID).Scan(&receivedQty); err != nil {
		t.Fatalf("read LPO quantity after rejected direct receipt: %v", err)
	}
	if stockQty != 0 || receivedQty != 0 {
		t.Fatalf("direct receipt changed stock: stock=%d received=%d, want both 0", stockQty, receivedQty)
	}
}

func TestCreateLPOAllowsZeroCostItems(t *testing.T) {
	database := newManualLPOTestDB(t)
	ctx := context.Background()
	var storeID string
	if err := database.QueryRow(ctx, `SELECT id FROM stores LIMIT 1`).Scan(&storeID); err != nil {
		t.Fatalf("load store: %v", err)
	}
	var userID string
	if err := database.QueryRow(ctx, `
		INSERT INTO users (id, name, email, password_hash, role, role_id, store_id, status, active)
		VALUES ('zero-cost-user', 'Zero Cost Admin', 'zero-cost@example.com', 'hash', 'admin',
			(SELECT id FROM roles WHERE name = 'admin'), ?1, 'active', TRUE)
		RETURNING id`, storeID).Scan(&userID); err != nil {
		t.Fatalf("insert LPO user: %v", err)
	}
	gin.SetMode(gin.TestMode)
	handler := &LPOHandler{DB: database}
	body := `{"supplier":{"name":"Promotional supplier","lead_time_days":0},"expected_date":"2026-10-01","items":[{"product_name":"Promotional sample","quantity_ordered":1,"unit_cost":0}]}`
	response := httptest.NewRecorder()
	requestContext, _ := gin.CreateTestContext(response)
	requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/lpos", strings.NewReader(body))
	requestContext.Set("user_id", userID)
	handler.Create(requestContext)
	if response.Code != http.StatusCreated {
		t.Fatalf("create zero-cost LPO status=%d body=%s", response.Code, response.Body.String())
	}
}

func TestCreateLPOIsIdempotentForOfflineRetry(t *testing.T) {
	database := newManualLPOTestDB(t)
	ctx := context.Background()
	var storeID, userID, supplierID, productID string
	if err := database.QueryRow(ctx, `SELECT id FROM stores LIMIT 1`).Scan(&storeID); err != nil {
		t.Fatalf("load store: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO users (id, name, email, password_hash, role, role_id, store_id, status, active)
		VALUES ('offline-lpo-user', 'Offline LPO Admin', 'offline-lpo@example.com', 'hash', 'admin',
			(SELECT id FROM roles WHERE name = 'admin'), ?1, 'active', TRUE) RETURNING id`, storeID).Scan(&userID); err != nil {
		t.Fatalf("create user: %v", err)
	}
	if err := database.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('Offline Retry Supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("create supplier: %v", err)
	}
	if err := database.QueryRow(ctx, `INSERT INTO products (sku, name, unit, price_cents) VALUES ('OFF-LPO-1', 'Offline LPO item', 'kg', 200) RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	body := `{"supplier_id":"` + supplierID + `","expected_date":"2026-10-04","idempotency_key":"device:lpo:one","device_id":"device","items":[{"product_id":"` + productID + `","quantity_ordered":3,"unit_cost":100}]}`
	gin.SetMode(gin.TestMode)
	handler := &LPOHandler{DB: database}
	call := func() *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		requestContext, _ := gin.CreateTestContext(recorder)
		requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/lpos", strings.NewReader(body))
		requestContext.Set("user_id", userID)
		handler.Create(requestContext)
		return recorder
	}
	first := call()
	second := call()
	if first.Code != http.StatusCreated || second.Code != http.StatusOK {
		t.Fatalf("LPO create statuses first=%d second=%d bodies=%s %s", first.Code, second.Code, first.Body.String(), second.Body.String())
	}
	var orders, lines int
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM local_purchase_orders WHERE idempotency_key = 'device:lpo:one'`).Scan(&orders); err != nil {
		t.Fatalf("count LPOs: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM lpo_items WHERE lpo_id = (SELECT id FROM local_purchase_orders WHERE idempotency_key = 'device:lpo:one')`).Scan(&lines); err != nil {
		t.Fatalf("count LPO items: %v", err)
	}
	if orders != 1 || lines != 1 {
		t.Fatalf("offline LPO replay created %d orders and %d lines; want one each", orders, lines)
	}
}

func newManualLPOTestDB(t *testing.T) *platformdb.DB {
	t.Helper()
	t.Setenv("SQLITE_PATH", filepath.Join(t.TempDir(), "manual-lpo-test.db"))
	database, err := platformdb.Connect()
	if err != nil {
		t.Fatalf("connect test database: %v", err)
	}
	if err := platformdb.RunMigrations(database); err != nil {
		_ = database.Close()
		t.Fatalf("run test migrations: %v", err)
	}
	t.Cleanup(func() {
		if err := database.Close(); err != nil {
			t.Errorf("close test database: %v", err)
		}
	})
	return database
}
