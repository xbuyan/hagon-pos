package sales

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pos-server/internal/pos"
	"pos-server/internal/quality"
	"pos-server/internal/testutil"

	"github.com/gin-gonic/gin"
)

func invokeSaleReturn(handler *SaleHandler, saleID, userID string, payload []byte) *httptest.ResponseRecorder {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(http.MethodPost, "/api/sales/"+saleID+"/return", bytes.NewReader(payload))
	context.Request.Header.Set("Content-Type", "application/json")
	context.Params = gin.Params{{Key: "id", Value: saleID}}
	context.Set("user_id", userID)
	handler.ReturnSale(context)
	return recorder
}

func TestCreateSaleKeepsVATInclusiveSubtotalAsAmountDue(t *testing.T) {
	database, storeID, userID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var productID string
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, stock_qty)
		VALUES ('VAT-001', 'VAT-inclusive product', 'each', 1000, 5)
		RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
		VALUES (?1, ?2, 5)`, productID, storeID); err != nil {
		t.Fatalf("create stock level: %v", err)
	}
	payload := `{"items":[{"product_id":"` + productID + `","quantity":2}],"payments":[{"method":"cash","amount_cents":2000}],"tax_cents":276,"customer_name":"Invoice Customer"}`
	recorder := httptest.NewRecorder()
	requestContext, _ := gin.CreateTestContext(recorder)
	requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/sales", bytes.NewBufferString(payload))
	requestContext.Request.Header.Set("Content-Type", "application/json")
	requestContext.Set("user_id", userID)
	handler := &SaleHandler{DB: database}
	handler.Create(requestContext)
	if recorder.Code != http.StatusCreated {
		t.Fatalf("create VAT-inclusive sale status=%d body=%s", recorder.Code, recorder.Body.String())
	}
	var subtotal, tax, total int64
	if err := database.QueryRow(ctx, `SELECT subtotal_cents, tax_cents, total_cents FROM sales WHERE customer_name = 'Invoice Customer'`).Scan(&subtotal, &tax, &total); err != nil {
		t.Fatalf("read created invoice totals: %v", err)
	}
	if subtotal != 2000 || tax != 276 || total != 2000 {
		t.Fatalf("invoice totals subtotal=%d tax=%d total=%d, want 2000, 276, 2000", subtotal, tax, total)
	}
}

func TestCreateSaleCannotDispatchPendingInspectionGRNStock(t *testing.T) {
	database, storeID, userID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var supplierID, productID string
	if err := database.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('Pending Supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("create supplier: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, stock_qty)
		VALUES ('PENDING-SALE-001', 'Pending Inspection Product', 'each', 500, 0)
		RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	var grnID string
	if err := database.QueryRow(ctx, `
		INSERT INTO goods_received_notes (grn_number, idempotency_key, device_id, store_id, supplier_id, warehouse_location, total_value_cents, received_by)
		VALUES ('GRN-2026-PENDING-001', 'pending-sale-grn', 'test-device', ?1, ?2, 'Main Warehouse', 1000, ?3)
		RETURNING id`, storeID, supplierID, userID).Scan(&grnID); err != nil {
		t.Fatalf("create pending GRN: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO goods_received_note_items (grn_id, product_id, product_name, product_sku, received_qty, unit_cost_cents, line_total_cents)
		VALUES (?1, ?2, 'Pending Inspection Product', 'PENDING-SALE-001', 2, 300, 600)`, grnID, productID); err != nil {
		t.Fatalf("create pending GRN item: %v", err)
	}

	recorder := httptest.NewRecorder()
	requestContext, _ := gin.CreateTestContext(recorder)
	requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/sales", bytes.NewBufferString(
		`{"items":[{"product_id":"`+productID+`","quantity":1}],"payments":[{"method":"cash","amount_cents":500}]}`,
	))
	requestContext.Request.Header.Set("Content-Type", "application/json")
	requestContext.Set("user_id", userID)
	(&SaleHandler{DB: database}).Create(requestContext)
	if recorder.Code != http.StatusConflict || !strings.Contains(recorder.Body.String(), "pending quality inspection") {
		t.Fatalf("pending-stock sale status=%d body=%s", recorder.Code, recorder.Body.String())
	}
	var saleCount, stockRows int
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM sales`).Scan(&saleCount); err != nil {
		t.Fatalf("count sales: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM stock_levels WHERE product_id = ?1`, productID).Scan(&stockRows); err != nil {
		t.Fatalf("count stock rows: %v", err)
	}
	if saleCount != 0 || stockRows != 0 {
		t.Fatalf("pending stock dispatch persisted sale=%d stock rows=%d", saleCount, stockRows)
	}
}

func TestCreateSaleIsIdempotentByLocalTransactionID(t *testing.T) {
	database, storeID, userID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var productID string
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, stock_qty)
		VALUES ('SALE-IDEM-001', 'Offline sale product', 'pcs', 500, 5) RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	if _, err := database.Exec(ctx, `INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand) VALUES (?1, ?2, 5)`, productID, storeID); err != nil {
		t.Fatalf("create stock level: %v", err)
	}
	payload := `{"local_transaction_id":"device:sale:one","device_id":"device","items":[{"product_id":"` + productID + `","quantity":2}],"payments":[{"method":"cash","amount_cents":1000}]}`
	handler := &SaleHandler{DB: database}
	call := func() *httptest.ResponseRecorder {
		recorder := httptest.NewRecorder()
		requestContext, _ := gin.CreateTestContext(recorder)
		requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/sales", bytes.NewBufferString(payload))
		requestContext.Request.Header.Set("Content-Type", "application/json")
		requestContext.Set("user_id", userID)
		handler.Create(requestContext)
		return recorder
	}
	first := call()
	if first.Code != http.StatusCreated {
		t.Fatalf("first sale status=%d body=%s", first.Code, first.Body.String())
	}
	second := call()
	if second.Code != http.StatusOK {
		t.Fatalf("replayed sale status=%d body=%s", second.Code, second.Body.String())
	}
	var saleCount, stockQty, warehouseQty int
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM sales WHERE local_transaction_id = 'device:sale:one'`).Scan(&saleCount); err != nil {
		t.Fatalf("count sale records: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT stock_qty FROM products WHERE id = ?1`, productID).Scan(&stockQty); err != nil {
		t.Fatalf("read product stock: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT quantity_on_hand FROM stock_levels WHERE product_id = ?1 AND warehouse_id = ?2`, productID, storeID).Scan(&warehouseQty); err != nil {
		t.Fatalf("read warehouse stock: %v", err)
	}
	if saleCount != 1 || stockQty != 3 || warehouseQty != 3 {
		t.Fatalf("replayed sale count=%d stock=%d warehouse=%d; want 1, 3, 3", saleCount, stockQty, warehouseQty)
	}
}

func TestManagerCanOverrideInvoiceUnitPrice(t *testing.T) {
	database, storeID, userID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var productID string
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, stock_qty)
		VALUES ('PRICE-001', 'Price override product', 'each', 1000, 5)
		RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
		VALUES (?1, ?2, 5)`, productID, storeID); err != nil {
		t.Fatalf("create stock level: %v", err)
	}
	payload := `{"items":[{"product_id":"` + productID + `","quantity":2,"unit_price_cents":750}],"payments":[{"method":"cash","amount_cents":1500}],"tax_cents":207,"customer_name":"Negotiated price customer"}`
	handler := &SaleHandler{DB: database}
	forbidden := httptest.NewRecorder()
	forbiddenContext, _ := gin.CreateTestContext(forbidden)
	forbiddenContext.Request = httptest.NewRequest(http.MethodPost, "/api/sales", bytes.NewBufferString(payload))
	forbiddenContext.Request.Header.Set("Content-Type", "application/json")
	forbiddenContext.Set("user_id", userID)
	forbiddenContext.Set("role", "cashier")
	handler.Create(forbiddenContext)
	if forbidden.Code != http.StatusForbidden {
		t.Fatalf("cashier price override status=%d body=%s, want %d", forbidden.Code, forbidden.Body.String(), http.StatusForbidden)
	}

	recorder := httptest.NewRecorder()
	requestContext, _ := gin.CreateTestContext(recorder)
	requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/sales", bytes.NewBufferString(payload))
	requestContext.Request.Header.Set("Content-Type", "application/json")
	requestContext.Set("user_id", userID)
	requestContext.Set("role", "manager")
	handler.Create(requestContext)
	if recorder.Code != http.StatusCreated {
		t.Fatalf("create custom-price invoice status=%d body=%s", recorder.Code, recorder.Body.String())
	}
	var unitPrice, quantity, subtotal int64
	if err := database.QueryRow(ctx, `
		SELECT si.unit_price_cents, si.quantity, s.subtotal_cents
		FROM sale_items si JOIN sales s ON s.id = si.sale_id
		WHERE s.customer_name = 'Negotiated price customer'`).Scan(&unitPrice, &quantity, &subtotal); err != nil {
		t.Fatalf("read custom-price invoice: %v", err)
	}
	if unitPrice != 750 || quantity != 2 || subtotal != 1500 {
		t.Fatalf("custom price stored as unit=%d quantity=%d subtotal=%d; want 750, 2, 1500", unitPrice, quantity, subtotal)
	}
}

func invokeTillForSalesTest(handler gin.HandlerFunc, method, path, userID string, payload []byte) *httptest.ResponseRecorder {
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(method, path, bytes.NewReader(payload))
	context.Request.Header.Set("Content-Type", "application/json")
	context.Set("user_id", userID)
	context.Set("role", "admin")
	handler(context)
	return recorder
}

func TestSaleReturnsArePersistedPartialAndCannotExceedPurchasedQuantity(t *testing.T) {
	database, storeID, userID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var productID, saleID string
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, stock_qty)
		VALUES ('RETURN-001', 'Return Test Product', 'each', 1000, 0)
		RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
		VALUES (?1, ?2, 0)`, productID, storeID); err != nil {
		t.Fatalf("create stock level: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO sales (receipt_no, cashier_id, store_id, subtotal_cents, discount_cents,
			tax_cents, total_cents, payment_method)
		VALUES ('RETURN-RCP-1', ?1, ?2, 3000, 0, 0, 3000, 'cash')
		RETURNING id`, userID, storeID).Scan(&saleID); err != nil {
		t.Fatalf("create sale: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO sale_items (sale_id, product_id, product_name, unit_price_cents, quantity, line_total_cents)
		VALUES (?1, ?2, 'Return Test Product', 1000, 3, 3000)`, saleID, productID); err != nil {
		t.Fatalf("create sale item: %v", err)
	}
	register := &pos.CashRegisterHandler{DB: database}
	opening := invokeTillForSalesTest(register.Open, http.MethodPost, "/api/tills", userID,
		[]byte(`{"terminal_id":"RETURN-TILL","device_id":"RETURN-DEVICE","opening_float_cents":10000}`))
	if opening.Code != http.StatusCreated {
		t.Fatalf("open register status=%d body=%s", opening.Code, opening.Body.String())
	}
	var opened struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(opening.Body.Bytes(), &opened); err != nil {
		t.Fatalf("decode opened till: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO till_sale_cash (sale_id, till_session_id, amount_cents)
		VALUES (?1, ?2, 3000)`, saleID, opened.ID); err != nil {
		t.Fatalf("associate cash sale with till: %v", err)
	}

	handler := &SaleHandler{DB: database}
	first := invokeSaleReturn(handler, saleID, userID, []byte(`{
		"reason":"partial return","refund_method":"cash",
		"items":[{"product_id":"`+productID+`","quantity":2}]
	}`))
	if first.Code != http.StatusOK {
		t.Fatalf("partial return status=%d body=%s", first.Code, first.Body.String())
	}
	var firstResult struct {
		ReturnID          string `json:"return_id"`
		RefundAmountCents int64  `json:"refund_amount_cents"`
		SaleStatus        string `json:"sale_status"`
	}
	if err := json.Unmarshal(first.Body.Bytes(), &firstResult); err != nil {
		t.Fatalf("decode partial return: %v", err)
	}
	if firstResult.ReturnID == "" || firstResult.RefundAmountCents != 2000 || firstResult.SaleStatus != "completed" {
		t.Fatalf("unexpected partial return result: %+v", firstResult)
	}

	excess := invokeSaleReturn(handler, saleID, userID, []byte(`{
		"reason":"over return","refund_method":"cash",
		"items":[{"product_id":"`+productID+`","quantity":2}]
	}`))
	if excess.Code != http.StatusBadRequest {
		t.Fatalf("over-return status=%d body=%s; want 400", excess.Code, excess.Body.String())
	}
	var persistedReturns int
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM sale_returns WHERE sale_id = ?1`, saleID).Scan(&persistedReturns); err != nil {
		t.Fatalf("count returns after rejected request: %v", err)
	}
	if persistedReturns != 1 {
		t.Fatalf("rejected return left %d records, want only the first return", persistedReturns)
	}

	last := invokeSaleReturn(handler, saleID, userID, []byte(`{
		"reason":"final item","refund_method":"cash",
		"items":[{"product_id":"`+productID+`","quantity":1}]
	}`))
	if last.Code != http.StatusOK {
		t.Fatalf("final return status=%d body=%s", last.Code, last.Body.String())
	}
	var finalResult struct {
		RefundAmountCents int64  `json:"refund_amount_cents"`
		SaleStatus        string `json:"sale_status"`
	}
	if err := json.Unmarshal(last.Body.Bytes(), &finalResult); err != nil {
		t.Fatalf("decode final return: %v", err)
	}
	if finalResult.RefundAmountCents != 1000 || finalResult.SaleStatus != "refunded" {
		t.Fatalf("unexpected final return result: %+v", finalResult)
	}

	var returnedQty, refundTotal, stockQty, expectedCash int64
	if err := database.QueryRow(ctx, `
		SELECT SUM(sri.quantity), SUM(sri.refund_amount_cents)
		FROM sale_return_items sri JOIN sale_returns sr ON sr.id = sri.return_id
		WHERE sr.sale_id = ?1`, saleID).Scan(&returnedQty, &refundTotal); err != nil {
		t.Fatalf("read returned quantities and refund total: %v", err)
	}
	if returnedQty != 3 || refundTotal != 3000 {
		t.Fatalf("persisted return quantity=%d refund=%d; want 3 and 3000", returnedQty, refundTotal)
	}
	if err := database.QueryRow(ctx, `SELECT stock_qty FROM products WHERE id = ?1`, productID).Scan(&stockQty); err != nil {
		t.Fatalf("read returned product stock: %v", err)
	}
	if stockQty != 0 {
		t.Fatalf("uninspected returned product stock=%d, want 0", stockQty)
	}
	inspectionRecorder := httptest.NewRecorder()
	inspectionContext, _ := gin.CreateTestContext(inspectionRecorder)
	inspectionContext.Request = httptest.NewRequest(http.MethodPost, "/api/quality", strings.NewReader(
		`{"reference":"RETURN-RCP-1","item_name":"Return Test Product","product_id":"`+productID+`","quantity_inspected":3,"status":"passed"}`,
	))
	inspectionContext.Set("user_id", userID)
	(&quality.Handler{DB: database}).Create(inspectionContext)
	if inspectionRecorder.Code != http.StatusCreated {
		t.Fatalf("passed return inspection status=%d body=%s", inspectionRecorder.Code, inspectionRecorder.Body.String())
	}
	if err := database.QueryRow(ctx, `SELECT stock_qty FROM products WHERE id = ?1`, productID).Scan(&stockQty); err != nil {
		t.Fatalf("read inspected return stock: %v", err)
	}
	if stockQty != 3 {
		t.Fatalf("product stock after passed inspection=%d, want 3", stockQty)
	}
	active := invokeTillForSalesTest(register.Active, http.MethodGet, "/api/tills/active?terminal_id=RETURN-TILL", userID, nil)
	if active.Code != http.StatusOK {
		t.Fatalf("load active till status=%d body=%s", active.Code, active.Body.String())
	}
	if err := database.QueryRow(ctx, `
		SELECT opening_float_cents
			+ COALESCE((SELECT SUM(amount_cents) FROM till_sale_cash WHERE till_session_id = ?1), 0)
			- COALESCE((SELECT SUM(amount_cents) FROM sale_return_payments WHERE till_session_id = ?1), 0)
		FROM till_sessions WHERE id = ?1`, opened.ID).Scan(&expectedCash); err != nil {
		t.Fatalf("read expected till balance: %v", err)
	}
	if expectedCash != 10000 {
		t.Fatalf("expected till cash=%d, want 10000 after sale and full cash refund", expectedCash)
	}
}
