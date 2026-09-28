package routes

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pos-server/internal/auth"
	"pos-server/internal/hr"
	"pos-server/internal/testutil"

	"github.com/gin-gonic/gin"
)

func TestRegisterAndGRNAPIRoutesAreRegistered(t *testing.T) {
	database, _, _ := testutil.NewTestDatabase(t)
	gin.SetMode(gin.TestMode)
	router := gin.New()
	Register(router, database)

	protectedRoutes := []string{
		"/api/tills/active?terminal_id=TILL-TEST",
		"/api/grns",
		"/api/maintenance/equipment",
		"/api/maintenance/requests",
		"/api/maintenance/work-orders",
		"/api/maintenance/spare-parts",
		"/api/maintenance/history",
		"/api/maintenance/alerts",
		"/api/maintenance/analytics",
		"/api/accounting",
		"/api/assets",
		"/api/attendance",
		"/api/branches",
		"/api/budgets",
		"/api/crm",
		"/api/expenses",
		"/api/finance",
		"/api/hr",
		"/api/inventory",
		"/api/loyalty",
		"/api/manufacturing",
		"/api/organizations",
		"/api/payroll",
		"/api/projects",
		"/api/quality",
		"/api/supply-chain",
		"/api/warehouses",
	}
	for _, path := range protectedRoutes {
		recorder := httptest.NewRecorder()
		router.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		if recorder.Code != http.StatusUnauthorized {
			t.Fatalf("GET %s status=%d body=%s, want protected route response %d instead of not found",
				path, recorder.Code, recorder.Body.String(), http.StatusUnauthorized)
		}
	}
	for _, path := range []string{"/api/hr/employee-1/status", "/api/payroll/run-1/status"} {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPatch, path, strings.NewReader(`{}`))
		router.ServeHTTP(recorder, request)
		if recorder.Code != http.StatusUnauthorized {
			t.Fatalf("PATCH %s status=%d body=%s, want protected route response %d instead of not found",
				path, recorder.Code, recorder.Body.String(), http.StatusUnauthorized)
		}
	}
}

func TestManagerCanSendLPO(t *testing.T) {
	database, storeID, _ := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var managerID string
	if err := database.QueryRow(ctx, `
		INSERT INTO users (name, email, password_hash, role, role_id, store_id, status, active)
		VALUES ('LPO Manager', 'lpo-manager@example.com', 'hash', 'manager',
			(SELECT id FROM roles WHERE name = 'manager'), ?1, 'active', TRUE)
		RETURNING id`, storeID).Scan(&managerID); err != nil {
		t.Fatalf("create manager user: %v", err)
	}
	var supplierID string
	if err := database.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('Manager Supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("create supplier: %v", err)
	}
	const lpoID = "manager-send-lpo"
	if _, err := database.Exec(ctx, `
		INSERT INTO local_purchase_orders (id, supplier_id, status, total_amount, created_by, lpo_number)
		VALUES (?1, ?2, 'draft', 1000, ?3, 'LPO-2026-9001')`, lpoID, supplierID, managerID); err != nil {
		t.Fatalf("create draft LPO: %v", err)
	}
	token, err := auth.GenerateToken(managerID, "manager", nil)
	if err != nil {
		t.Fatalf("generate manager token: %v", err)
	}
	gin.SetMode(gin.TestMode)
	router := gin.New()
	Register(router, database)
	request := httptest.NewRequest(http.MethodPost, "/api/lpos/"+lpoID+"/send", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("manager send LPO status=%d body=%s, want %d", response.Code, response.Body.String(), http.StatusOK)
	}
	var status string
	if err := database.QueryRow(ctx, `SELECT status FROM local_purchase_orders WHERE id = ?1`, lpoID).Scan(&status); err != nil {
		t.Fatalf("read sent LPO status: %v", err)
	}
	if status != "sent" {
		t.Fatalf("LPO status=%q, want sent", status)
	}
}

func TestEmployeeOnboardingAndStatusTransition(t *testing.T) {
	database, _, _ := testutil.NewTestDatabase(t)
	handler := &hr.Handler{DB: database}
	gin.SetMode(gin.TestMode)

	create := httptest.NewRecorder()
	createContext, _ := gin.CreateTestContext(create)
	createContext.Request = httptest.NewRequest(http.MethodPost, "/api/hr", strings.NewReader(`{"employee_number":"EMP-100","name":"Jamie Otieno","role":"Technician","hire_date":"2026-09-01"}`))
	handler.Create(createContext)
	if create.Code != http.StatusCreated {
		t.Fatalf("onboard employee status=%d body=%s", create.Code, create.Body.String())
	}
	var employee hr.Employee
	if err := json.Unmarshal(create.Body.Bytes(), &employee); err != nil {
		t.Fatalf("decode employee: %v", err)
	}
	if employee.Status != "active" || employee.EmployeeNumber != "EMP-100" {
		t.Fatalf("unexpected onboarded employee: %#v", employee)
	}

	status := httptest.NewRecorder()
	statusContext, _ := gin.CreateTestContext(status)
	statusContext.Params = gin.Params{{Key: "id", Value: employee.ID}}
	statusContext.Request = httptest.NewRequest(http.MethodPatch, "/api/hr/"+employee.ID+"/status", strings.NewReader(`{"status":"on_leave"}`))
	handler.UpdateStatus(statusContext)
	if status.Code != http.StatusOK || !strings.Contains(status.Body.String(), `"status":"on_leave"`) {
		t.Fatalf("employee status transition=%d body=%s", status.Code, status.Body.String())
	}
}
