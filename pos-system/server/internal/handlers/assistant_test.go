package handlers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"pos-server/internal/db"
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
					t.Fatalf("request host = %q, want Gemini API host", request.URL.Host)
				}
				if request.URL.Path != "/v1beta/models/gemini-2.5-flash-lite:generateContent" {
					t.Fatalf("request path = %q, want configured Gemini model", request.URL.Path)
				}
				if request.Header.Get("x-goog-api-key") != "test-key" {
					t.Fatal("Gemini API key header was not set")
				}
				if request.URL.Query().Has("key") {
					t.Fatal("API key must not be sent in the URL")
				}

				var payload geminiRequest
				if err := json.NewDecoder(request.Body).Decode(&payload); err != nil {
					t.Fatalf("decode Gemini request: %v", err)
				}
				if payload.SystemInstruction.Parts[0].Text != "POS context" {
					t.Fatal("system instruction was not sent")
				}
				if len(payload.Contents) != 2 || payload.Contents[0].Role != "model" ||
					payload.Contents[1].Role != "user" {
					t.Fatalf("unexpected Gemini contents: %+v", payload.Contents)
				}
				if payload.GenerationConfig.MaxOutputTokens != 700 {
					t.Fatalf("max output tokens = %d, want 700", payload.GenerationConfig.MaxOutputTokens)
				}
				return &http.Response{
					StatusCode: http.StatusOK,
					Body:       io.NopCloser(strings.NewReader(`{"candidates":[{"content":{"role":"model","parts":[{"text":"Review the low-stock list."}]}}]}`)),
					Header:     make(http.Header),
				}, nil
			}),
		},
	}

	payload := geminiRequest{
		SystemInstruction: geminiContent{Parts: []geminiPart{{Text: "POS context"}}},
		Contents: []geminiContent{
			{Role: "model", Parts: []geminiPart{{Text: "Prior answer"}}},
			{Role: "user", Parts: []geminiPart{{Text: "What should I restock?"}}},
		},
	}
	payload.GenerationConfig.MaxOutputTokens = 700
	answer, err := handler.requestGemini(context.Background(), "test-key", "gemini-2.5-flash-lite", payload)
	if err != nil {
		t.Fatalf("requestGemini: %v", err)
	}
	if answer != "Review the low-stock list." {
		t.Fatalf("answer = %q, want Gemini response", answer)
	}
}

func TestRequestGeminiRejectsProviderErrors(t *testing.T) {
	handler := &AssistantHandler{
		Client: &http.Client{
			Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
				return &http.Response{
					StatusCode: http.StatusTooManyRequests,
					Body:       io.NopCloser(strings.NewReader(`{"error":{"message":"rate limit"}}`)),
					Header:     make(http.Header),
				}, nil
			}),
		},
	}

	_, err := handler.requestGemini(context.Background(), "test-key", "gemini-2.5-flash-lite", geminiRequest{})
	if err == nil {
		t.Fatal("expected an error for a non-successful Gemini response")
	}
	var providerErr geminiHTTPError
	if !errors.As(err, &providerErr) || providerErr.statusCode != http.StatusTooManyRequests {
		t.Fatalf("provider error = %v, want HTTP %d", err, http.StatusTooManyRequests)
	}
	if strings.Contains(err.Error(), "rate limit") {
		t.Fatal("provider error details should not be returned to logs")
	}
}

func TestLoadAssistantAnomaliesFindsReviewSignals(t *testing.T) {
	database := newAssistantTestDB(t)
	ctx := context.Background()

	var storeID string
	if err := database.QueryRow(ctx, `SELECT id FROM stores LIMIT 1`).Scan(&storeID); err != nil {
		t.Fatalf("load seeded store: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO users (id, name, email, password_hash, role, role_id, store_id, status, active)
		VALUES ('test-cashier', 'Test Cashier', 'cashier@test.invalid', 'hash', 'cashier',
			(SELECT id FROM roles WHERE name = 'cashier'), ?1, 'active', TRUE)`,
		storeID,
	); err != nil {
		t.Fatalf("insert test cashier: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO products (id, sku, name, price_cents, cost_cents, stock_qty, reorder_level)
		VALUES ('test-product', 'TEST-1', 'Test product', 1000, 500, 0, 2)`); err != nil {
		t.Fatalf("insert test product: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO stock_levels (product_id, warehouse_id, quantity_on_hand)
		VALUES ('test-product', ?1, 0)`, storeID); err != nil {
		t.Fatalf("insert test stock level: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO stock_movements (product_id, warehouse_id, change_qty, reason, movement_type, created_by)
		VALUES ('test-product', ?1, 25, 'count adjustment', 'adjustment', 'test-cashier')`,
		storeID,
	); err != nil {
		t.Fatalf("insert test stock movement: %v", err)
	}
	for index := 1; index <= 3; index++ {
		saleID := fmt.Sprintf("test-sale-%d", index)
		if _, err := database.Exec(ctx, `
			INSERT INTO sales (id, receipt_no, cashier_id, store_id, subtotal_cents, discount_cents,
				total_cents, payment_method, status)
			VALUES (?1, ?2, 'test-cashier', ?3, 1000, 250, 750, 'cash', 'completed')`,
			saleID, "TEST-RCT-"+strconv.Itoa(index), storeID,
		); err != nil {
			t.Fatalf("insert test sale: %v", err)
		}
		if _, err := database.Exec(ctx, `
			INSERT INTO sale_returns (id, sale_id, returned_by, reason)
			VALUES (?1, ?2, 'test-cashier', 'test return')`,
			"test-return-"+strconv.Itoa(index), saleID,
		); err != nil {
			t.Fatalf("insert test return: %v", err)
		}
	}

	handler := &AssistantHandler{DB: database}
	anomalies := make([]assistantAnomaly, 0)
	if err := handler.loadAssistantAnomalies(ctx, storeID, "admin", &anomalies); err != nil {
		t.Fatalf("load anomalies: %v", err)
	}

	got := make(map[string]assistantAnomaly, len(anomalies))
	for _, anomaly := range anomalies {
		got[anomaly.Category] = anomaly
	}
	if anomaly := got["high_discount_sales"]; anomaly.Count != 3 {
		t.Errorf("high-discount count = %d, want 3", anomaly.Count)
	} else if len(anomaly.Actors) != 1 || anomaly.Actors[0] != "Test Cashier" {
		t.Errorf("high-discount staff signal = %+v, want Test Cashier", anomaly)
	}
	if anomaly := got["frequent_returns"]; anomaly.Count != 1 || len(anomaly.Actors) != 1 ||
		anomaly.Actors[0] != "Test Cashier" {
		t.Errorf("frequent return signal = %+v, want one staff member", anomaly)
	}
	if anomaly := got["large_stock_adjustments"]; anomaly.Count != 1 {
		t.Errorf("large stock adjustment count = %d, want 1", anomaly.Count)
	}
	if anomaly := got["stock_level_mismatches"]; anomaly.Count != 1 {
		t.Errorf("stock mismatch count = %d, want 1", anomaly.Count)
	}

	cashierSignals := make([]assistantAnomaly, 0)
	if err := handler.loadAssistantAnomalies(ctx, storeID, "cashier", &cashierSignals); err != nil {
		t.Fatalf("load cashier anomalies: %v", err)
	}
	for _, anomaly := range cashierSignals {
		if len(anomaly.Actors) > 0 {
			t.Error("cashier response must not identify staff by name")
		}
	}
}

func newAssistantTestDB(t *testing.T) *db.DB {
	t.Helper()
	t.Setenv("SQLITE_PATH", filepath.Join(t.TempDir(), "assistant-test.db"))
	database, err := db.Connect()
	if err != nil {
		t.Fatalf("connect test database: %v", err)
	}
	t.Cleanup(func() {
		if err := database.Close(); err != nil {
			t.Errorf("close test database: %v", err)
		}
	})
	if err := db.RunMigrations(database); err != nil {
		t.Fatalf("run test migrations: %v", err)
	}
	return database
}
