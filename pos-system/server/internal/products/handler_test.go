package products

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pos-server/internal/testutil"

	"github.com/gin-gonic/gin"
)

func TestListReportsLegacyStockUntilWarehouseBalanceExists(t *testing.T) {
	database, _, _ := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var productID string
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, cost_cents, stock_qty, reorder_level)
		VALUES ('LEGACY-001', 'Legacy stock product', 'each', 500, 300, 8, 2)
		RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create legacy product: %v", err)
	}
	handler := &ProductHandler{DB: database}
	listStock := func() int {
		recorder := httptest.NewRecorder()
		requestContext, _ := gin.CreateTestContext(recorder)
		requestContext.Request = httptest.NewRequest(http.MethodGet, "/api/products", nil)
		handler.List(requestContext)
		if recorder.Code != http.StatusOK {
			t.Fatalf("list products status=%d body=%s", recorder.Code, recorder.Body.String())
		}
		var products []struct {
			ID       string `json:"id"`
			StockQty int    `json:"stock_qty"`
		}
		if err := json.Unmarshal(recorder.Body.Bytes(), &products); err != nil {
			t.Fatalf("decode products: %v", err)
		}
		for _, product := range products {
			if product.ID == productID {
				return product.StockQty
			}
		}
		t.Fatalf("legacy product %s missing from list", productID)
		return 0
	}
	if stock := listStock(); stock != 8 {
		t.Fatalf("legacy stock=%d, want 8", stock)
	}
	var storeID string
	if err := database.QueryRow(ctx, `SELECT id FROM stores ORDER BY created_at LIMIT 1`).Scan(&storeID); err != nil {
		t.Fatalf("load default store: %v", err)
	}
	if _, err := database.Exec(ctx, `INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand) VALUES (?1, ?2, 3)`, productID, storeID); err != nil {
		t.Fatalf("create warehouse balance: %v", err)
	}
	if stock := listStock(); stock != 3 {
		t.Fatalf("warehouse stock=%d, want authoritative balance 3", stock)
	}
}

func TestProductSupplierAssignmentCanBeCreatedUpdatedAndListed(t *testing.T) {
	database, _, userID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var supplierID string
	if err := database.QueryRow(ctx, `
		INSERT INTO suppliers (name) VALUES ('Product Supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("create supplier: %v", err)
	}

	gin.SetMode(gin.TestMode)
	handler := &ProductHandler{DB: database}
	createBody := `{"sku":"SUP-001","name":"Supplier Product","unit":"kg","price_cents":1000,"cost_cents":400,"stock_qty":0,"reorder_level":5,"supplier_id":"` + supplierID + `"}`
	createResponse := httptest.NewRecorder()
	createContext, _ := gin.CreateTestContext(createResponse)
	createContext.Request = httptest.NewRequest(http.MethodPost, "/api/products", strings.NewReader(createBody))
	createContext.Request.Header.Set("Content-Type", "application/json")
	createContext.Set("user_id", userID)
	handler.Create(createContext)
	if createResponse.Code != http.StatusCreated {
		t.Fatalf("create product status=%d body=%s", createResponse.Code, createResponse.Body.String())
	}
	var created struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(createResponse.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode product response: %v", err)
	}

	updateBody := `{"sku":"SUP-001","name":"Supplier Product Updated","unit":"kg","price_cents":1200,"cost_cents":500,"stock_qty":0,"reorder_level":8,"supplier_id":"` + supplierID + `"}`
	updateResponse := httptest.NewRecorder()
	updateContext, _ := gin.CreateTestContext(updateResponse)
	updateContext.Request = httptest.NewRequest(http.MethodPut, "/api/products/"+created.ID, strings.NewReader(updateBody))
	updateContext.Request.Header.Set("Content-Type", "application/json")
	updateContext.Params = gin.Params{{Key: "id", Value: created.ID}}
	updateContext.Set("user_id", userID)
	handler.Update(updateContext)
	if updateResponse.Code != http.StatusOK {
		t.Fatalf("update product status=%d body=%s", updateResponse.Code, updateResponse.Body.String())
	}

	listResponse := httptest.NewRecorder()
	listContext, _ := gin.CreateTestContext(listResponse)
	listContext.Request = httptest.NewRequest(http.MethodGet, "/api/products", nil)
	handler.List(listContext)
	if listResponse.Code != http.StatusOK {
		t.Fatalf("list products status=%d body=%s", listResponse.Code, listResponse.Body.String())
	}
	var listed []struct {
		ID           string  `json:"id"`
		SupplierID   *string `json:"supplier_id"`
		SupplierName string  `json:"supplier_name"`
		Name         string  `json:"name"`
	}
	if err := json.Unmarshal(listResponse.Body.Bytes(), &listed); err != nil {
		t.Fatalf("decode product list: %v", err)
	}
	for _, product := range listed {
		if product.ID == created.ID {
			if product.SupplierID == nil || *product.SupplierID != supplierID ||
				product.SupplierName != "Product Supplier" || product.Name != "Supplier Product Updated" {
				t.Fatalf("supplier assignment mismatch: %+v", product)
			}
			return
		}
	}
	t.Fatalf("created product %s not found in list", created.ID)
}

func TestAdjustStockCannotTargetAnotherUsersStore(t *testing.T) {
	database, _, userID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var otherStoreID string
	if err := database.QueryRow(ctx, `INSERT INTO stores (name) VALUES ('Other Branch') RETURNING id`).Scan(&otherStoreID); err != nil {
		t.Fatalf("create second store: %v", err)
	}
	var productID string
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents) VALUES ('SCOPE-001', 'Scoped Product', 'each', 100)
		RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	var assignedStore string
	if err := database.QueryRow(ctx, `SELECT store_id FROM users WHERE id = ?1`, userID).Scan(&assignedStore); err != nil {
		t.Fatalf("load user's store: %v", err)
	}
	if _, err := database.Exec(ctx, `UPDATE users SET role = 'manager' WHERE id = ?1`, userID); err != nil {
		t.Fatalf("make test user a manager: %v", err)
	}

	handler := &ProductHandler{DB: database}
	payload := []byte(`{"change_qty":5,"reason":"restock","warehouse_id":"` + otherStoreID + `"}`)
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodPatch, "/api/products/"+productID+"/stock", bytes.NewReader(payload))
	context.Request.Header.Set("Content-Type", "application/json")
	context.Params = gin.Params{{Key: "id", Value: productID}}
	context.Set("user_id", userID)
	handler.AdjustStock(context)
	if recorder.Code != http.StatusForbidden {
		t.Fatalf("status=%d body=%s, want 403", recorder.Code, recorder.Body.String())
	}
	var stockRows int
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM stock_levels WHERE product_id = ?1`, productID).Scan(&stockRows); err != nil {
		t.Fatalf("count stock rows: %v", err)
	}
	if stockRows != 0 {
		t.Fatalf("cross-store stock adjustment created %d rows", stockRows)
	}

	recorder = httptest.NewRecorder()
	context, _ = gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodPatch, "/api/products/"+productID+"/stock", bytes.NewReader(
		[]byte(`{"change_qty":5,"reason":"restock"}`),
	))
	context.Request.Header.Set("Content-Type", "application/json")
	context.Params = gin.Params{{Key: "id", Value: productID}}
	context.Set("user_id", userID)
	handler.AdjustStock(context)
	if recorder.Code != http.StatusConflict {
		t.Fatalf("uninspected stock adjustment status=%d body=%s, want 409", recorder.Code, recorder.Body.String())
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM stock_levels WHERE product_id = ?1`, productID).Scan(&stockRows); err != nil {
		t.Fatalf("count stock rows after blocked adjustment: %v", err)
	}
	if stockRows != 0 {
		t.Fatalf("uninspected adjustment created %d stock rows", stockRows)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO quality_inspections (reference, item_name, product_id, quantity_inspected, inspector, status)
		VALUES ('STOCK-ADJUST-001', 'Scoped Product', ?1, 5, 'Test Inspector', 'passed')`, productID); err != nil {
		t.Fatalf("create passed stock inspection: %v", err)
	}

	recorder = httptest.NewRecorder()
	context, _ = gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodPatch, "/api/products/"+productID+"/stock", bytes.NewReader(
		[]byte(`{"change_qty":5,"reason":"restock"}`),
	))
	context.Request.Header.Set("Content-Type", "application/json")
	context.Params = gin.Params{{Key: "id", Value: productID}}
	context.Set("user_id", userID)
	handler.AdjustStock(context)
	if recorder.Code != http.StatusOK {
		t.Fatalf("assigned-store adjustment status=%d body=%s", recorder.Code, recorder.Body.String())
	}
	var onHand int
	if err := database.QueryRow(ctx, `SELECT quantity_on_hand FROM stock_levels WHERE product_id = ?1 AND warehouse_id = ?2`, productID, assignedStore).Scan(&onHand); err != nil {
		t.Fatalf("read assigned-store stock: %v", err)
	}
	if onHand != 5 {
		t.Fatalf("assigned-store quantity=%d, want 5", onHand)
	}
}
