package ai

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"

	"pos-server/internal/testutil"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(request *http.Request) (*http.Response, error) {
	return f(request)
}

func TestRequestGemini(t *testing.T) {
	handler := &AssistantHandler{
		Client: &http.Client{
			Transport: roundTripFunc(func(request *http.Request) (*http.Response, error) {
				if request.URL.Host != "generativelanguage.googleapis.com" {
					t.Fatalf("request host = %q, want generativelanguage.googleapis.com", request.URL.Host)
				}
				if request.URL.Path != "/v1beta/models/gemini-3.5-flash-lite:generateContent" {
					t.Fatalf("request path = %q", request.URL.Path)
				}
				if request.Header.Get("x-goog-api-key") != "test-key" {
					t.Fatal("Gemini API key header was not set")
				}
				if strings.Contains(request.URL.String(), "test-key") {
					t.Fatal("Gemini key must not be placed in the request URL")
				}

				var payload geminiRequest
				if err := json.NewDecoder(request.Body).Decode(&payload); err != nil {
					t.Fatalf("decode Gemini request: %v", err)
				}
				if len(payload.SystemInstruction.Parts) != 1 ||
					!strings.Contains(payload.SystemInstruction.Parts[0].Text, "Hagon POS Assistant") ||
					len(payload.Contents) != 2 ||
					payload.Contents[0].Role != "model" ||
					payload.Contents[1].Role != "user" ||
					payload.GenerationConfig.MaxOutputTokens != 700 {
					t.Fatalf("unexpected Gemini payload: %+v", payload)
				}
				return &http.Response{
					StatusCode: http.StatusOK,
					Body:       io.NopCloser(strings.NewReader(`{"candidates":[{"content":{"role":"model","parts":[{"text":"Review the low-stock list."}]}}]}`)),
					Header:     make(http.Header),
				}, nil
			}),
		},
	}

	var payload geminiRequest
	payload.SystemInstruction = geminiContent{Parts: []geminiPart{{Text: "Hagon POS Assistant rules"}}}
	payload.Contents = []geminiContent{
		{Role: "model", Parts: []geminiPart{{Text: "Check inventory."}}},
		{Role: "user", Parts: []geminiPart{{Text: "What should I restock?"}}},
	}
	payload.GenerationConfig.MaxOutputTokens = 700
	answer, err := handler.requestGemini(context.Background(), "test-key", "gemini-3.5-flash-lite", payload)
	if err != nil {
		t.Fatalf("requestGemini: %v", err)
	}
	if answer != "Review the low-stock list." {
		t.Fatalf("answer = %q, want assistant response", answer)
	}
}

func TestRequestGeminiRejectsProviderErrors(t *testing.T) {
	handler := &AssistantHandler{
		Client: &http.Client{
			Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
				return &http.Response{
					StatusCode: http.StatusTooManyRequests,
					Body:       io.NopCloser(strings.NewReader(`{"error":{"message":"provider quota details"}}`)),
					Header:     make(http.Header),
				}, nil
			}),
		},
	}

	_, err := handler.requestGemini(context.Background(), "test-key", "gemini-3.5-flash-lite", geminiRequest{})
	if err == nil {
		t.Fatal("expected an error for a non-successful Gemini response")
	}
	if strings.Contains(err.Error(), "quota details") {
		t.Fatal("provider error details should not be returned")
	}
}

func TestLoadAssistantContextIncludesStoreAnomalySignals(t *testing.T) {
	database, storeID, userID := testutil.NewTestDatabase(t)
	handler := &AssistantHandler{DB: database}
	ctx := context.Background()
	var productID string
	if err := handler.DB.QueryRow(ctx, `
		INSERT INTO products (sku, name, unit, price_cents, cost_cents)
		VALUES ('ASSIST-001', 'Assistant Test Product', 'each', 1000, 500)
		RETURNING id`).Scan(&productID); err != nil {
		t.Fatalf("create product: %v", err)
	}
	var completedSaleID string
	if err := handler.DB.QueryRow(ctx, `
		INSERT INTO sales (receipt_no, cashier_id, store_id, subtotal_cents, discount_cents,
		                   tax_cents, total_cents, payment_method, status)
		VALUES ('RCP-ASSIST-1', ?1, ?2, 50000, 12000, 0, 38000, 'mpesa', 'completed')
		RETURNING id`, userID, storeID).Scan(&completedSaleID); err != nil {
		t.Fatalf("create completed sale: %v", err)
	}
	if _, err := handler.DB.Exec(ctx, `
		INSERT INTO sales (receipt_no, cashier_id, store_id, subtotal_cents, discount_cents,
		                   tax_cents, total_cents, payment_method, status)
		VALUES ('RCP-ASSIST-2', ?1, ?2, 1000, 0, 0, 1000, 'cash', 'voided')`,
		userID, storeID); err != nil {
		t.Fatalf("create voided sale: %v", err)
	}
	for range 2 {
		if _, err := handler.DB.Exec(ctx, `
			INSERT INTO sale_returns (sale_id, returned_by, reason) VALUES (?1, ?2, 'test return')`,
			completedSaleID, userID); err != nil {
			t.Fatalf("create sale return: %v", err)
		}
	}
	for range 2 {
		if _, err := handler.DB.Exec(ctx, `
			INSERT INTO payments (sale_id, method, amount_cents, reference)
			VALUES (?1, 'mpesa', 19000, 'DUPLICATE-REF')`, completedSaleID); err != nil {
			t.Fatalf("create payment: %v", err)
		}
	}
	if _, err := handler.DB.Exec(ctx, `
		INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand) VALUES (?1, ?2, 10)`,
		productID, storeID); err != nil {
		t.Fatalf("create stock level: %v", err)
	}
	if _, err := handler.DB.Exec(ctx, `
		INSERT INTO stock_movements (product_id, warehouse_id, movement_type, change_qty, reason)
		VALUES (?1, ?2, 'adjustment', -30, 'test adjustment')`, productID, storeID); err != nil {
		t.Fatalf("create stock movement: %v", err)
	}

	facts, err := handler.loadAssistantContext(ctx, userID)
	if err != nil {
		t.Fatalf("load assistant context: %v", err)
	}
	if facts.Anomalies.HighDiscountSales7Days != 1 ||
		facts.Anomalies.VoidedSales7Days != 1 ||
		facts.Anomalies.Returns7Days != 2 ||
		facts.Anomalies.RepeatReturnSales7Days != 1 ||
		facts.Anomalies.DuplicateMpesaReferences7Days != 1 ||
		facts.Anomalies.StockMovementMismatches != 1 ||
		facts.Anomalies.LargeAdjustments7Days != 1 {
		t.Fatalf("unexpected anomaly signals: %+v", facts.Anomalies)
	}
}
