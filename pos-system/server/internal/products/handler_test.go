package products

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"pos-server/internal/testutil"
)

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
