package pos

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"
	"pos-server/internal/testutil"
)

func invokeTillHandler(handler gin.HandlerFunc, method, path, userID, role string, payload []byte) *httptest.ResponseRecorder {
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(method, path, bytes.NewReader(payload))
	context.Request.Header.Set("Content-Type", "application/json")
	context.Set("user_id", userID)
	context.Set("role", role)
	if strings.Contains(path, "/movements") {
		context.Params = gin.Params{{Key: "terminal", Value: "TILL-TEST"}}
	}
	if strings.Contains(path, "/close") {
		segments := strings.Split(path, "/")
		context.Params = gin.Params{{Key: "id", Value: segments[len(segments)-2]}}
	}
	handler(context)
	return recorder
}

func TestCashRegisterOpenMovementAndClose(t *testing.T) {
	database, storeID, userID := testutil.NewTestDatabase(t)
	handler := &CashRegisterHandler{DB: database}

	openPayload := []byte(`{"terminal_id":"TILL-TEST","device_id":"DEVICE-TEST","opening_float_cents":500000}`)
	opened := invokeTillHandler(handler.Open, http.MethodPost, "/api/tills", userID, "cashier", openPayload)
	if opened.Code != http.StatusCreated {
		t.Fatalf("open status=%d body=%s", opened.Code, opened.Body.String())
	}
	var session tillSessionResponse
	if err := json.Unmarshal(opened.Body.Bytes(), &session); err != nil {
		t.Fatalf("decode open response: %v", err)
	}
	if session.Status != "OPEN" || session.ExpectedCashCents != 500000 || len(session.Movements) != 1 {
		t.Fatalf("unexpected opened session: %+v", session)
	}

	duplicate := invokeTillHandler(handler.Open, http.MethodPost, "/api/tills", userID, "cashier", openPayload)
	if duplicate.Code != http.StatusConflict {
		t.Fatalf("duplicate open status=%d body=%s, want 409", duplicate.Code, duplicate.Body.String())
	}

	ctx := context.Background()
	var saleID string
	if err := handler.DB.QueryRow(ctx, `
		INSERT INTO sales (receipt_no, cashier_id, store_id, subtotal_cents, discount_cents,
		                   tax_cents, total_cents, payment_method)
		VALUES ('TILL-RCP-1', ?1, ?2, 100000, 0, 0, 100000, 'cash')
		RETURNING id`, userID, storeID).Scan(&saleID); err != nil {
		t.Fatalf("insert cash sale: %v", err)
	}
	if _, err := handler.DB.Exec(ctx, `
		INSERT INTO till_sale_cash (sale_id, till_session_id, amount_cents) VALUES (?1, ?2, 100000)`,
		saleID, session.ID); err != nil {
		t.Fatalf("associate cash sale: %v", err)
	}

	active := invokeTillHandler(handler.Active, http.MethodGet, "/api/tills/active?terminal_id=TILL-TEST", userID, "cashier", nil)
	if active.Code != http.StatusOK {
		t.Fatalf("active status=%d body=%s", active.Code, active.Body.String())
	}
	var activeResponse struct {
		Session tillSessionResponse `json:"session"`
	}
	if err := json.Unmarshal(active.Body.Bytes(), &activeResponse); err != nil {
		t.Fatalf("decode active session: %v", err)
	}
	if activeResponse.Session.ExpectedCashCents != 600000 || activeResponse.Session.CashSalesCents != 100000 {
		t.Fatalf("cash sale not included in expected drawer cash: %+v", activeResponse.Session)
	}

	movementPayload := []byte(`{"movement_type":"CASH_DROP","amount_cents":25000,"reason":"Safe deposit"}`)
	movementPath := "/api/tills/TILL-TEST/movements"
	movement := invokeTillHandler(handler.Movement, http.MethodPost, movementPath, userID, "cashier", movementPayload)
	if movement.Code != http.StatusOK {
		t.Fatalf("movement status=%d body=%s", movement.Code, movement.Body.String())
	}
	if err := json.Unmarshal(movement.Body.Bytes(), &session); err != nil {
		t.Fatalf("decode movement response: %v", err)
	}
	if session.ExpectedCashCents != 575000 || session.CashOutCents != 25000 {
		t.Fatalf("movement not reflected in drawer total: %+v", session)
	}

	excessiveOut := invokeTillHandler(handler.Movement, http.MethodPost, movementPath, userID, "cashier",
		[]byte(`{"movement_type":"CASH_OUT","amount_cents":600000,"reason":"Too large"}`))
	if excessiveOut.Code != http.StatusConflict {
		t.Fatalf("excessive cash out status=%d body=%s, want 409", excessiveOut.Code, excessiveOut.Body.String())
	}

	closePayload := []byte(`{"counted_cash_cents":570000,"notes":"Short by 5000"}`)
	closed := invokeTillHandler(handler.Close, http.MethodPost, "/api/tills/"+session.ID+"/close", userID, "cashier", closePayload)
	if closed.Code != http.StatusOK {
		t.Fatalf("close status=%d body=%s", closed.Code, closed.Body.String())
	}
	if err := json.Unmarshal(closed.Body.Bytes(), &session); err != nil {
		t.Fatalf("decode close response: %v", err)
	}
	if session.Status != "CLOSED" || session.VarianceCents == nil || *session.VarianceCents != -5000 {
		t.Fatalf("unexpected close reconciliation: %+v", session)
	}
	var auditEvents int
	if err := handler.DB.QueryRow(ctx, `SELECT COUNT(*) FROM audit_logs WHERE entity = 'till_session'`).Scan(&auditEvents); err != nil {
		t.Fatalf("count till audit events: %v", err)
	}
	if auditEvents != 3 {
		t.Fatalf("till audit events=%d, want open, movement, and close", auditEvents)
	}
}
