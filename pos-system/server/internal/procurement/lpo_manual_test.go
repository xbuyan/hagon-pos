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

	for _, test := range []struct {
		status string
	}{
		{status: "partially_received"},
		{status: "received"},
	} {
		body := `{"items":[{"lpo_item_id":"` + itemID + `","received_quantity":1}]}`
		response := httptest.NewRecorder()
		requestContext, _ := gin.CreateTestContext(response)
		requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/lpos/"+created.ID+"/receive", strings.NewReader(body))
		requestContext.Params = gin.Params{{Key: "id", Value: created.ID}}
		requestContext.Set("user_id", userID)
		handler.ReceiveGoods(requestContext)
		if response.Code != http.StatusOK {
			t.Fatalf("receive LPO status = %d, want %d: %s", response.Code, http.StatusOK, response.Body.String())
		}
		var result struct {
			Status string `json:"status"`
		}
		if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
			t.Fatalf("decode receive response: %v", err)
		}
		if result.Status != test.status {
			t.Fatalf("receive status = %q, want %q", result.Status, test.status)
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
	if received != 2 || movementCount != 0 {
		t.Fatalf("manual LPO receive: received=%d, stock movements=%d; want 2 and 0", received, movementCount)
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
