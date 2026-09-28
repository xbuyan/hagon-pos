package hr

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pos-server/internal/testutil"

	"github.com/gin-gonic/gin"
)

func TestEmployeeLifecycle(t *testing.T) {
	database, _, _ := testutil.NewTestDatabase(t)
	handler := &Handler{DB: database}
	gin.SetMode(gin.TestMode)

	create := httptest.NewRecorder()
	createContext, _ := gin.CreateTestContext(create)
	createContext.Request = httptest.NewRequest(http.MethodPost, "/api/hr", strings.NewReader(`{"employee_number":"EMP-100","name":"Jamie Otieno","email":"jamie@example.test","phone":"0700000000","role":"Technician","department":"Maintenance","employment_type":"full_time","hire_date":"2026-09-01"}`))
	handler.Create(createContext)
	if create.Code != http.StatusCreated {
		t.Fatalf("create employee status=%d body=%s", create.Code, create.Body.String())
	}
	var created Employee
	if err := json.Unmarshal(create.Body.Bytes(), &created); err != nil {
		t.Fatalf("decode employee: %v", err)
	}
	if created.EmployeeNumber != "EMP-100" || created.HireDate != "2026-09-01" || created.Status != "active" {
		t.Fatalf("unexpected employee: %#v", created)
	}

	status := httptest.NewRecorder()
	statusContext, _ := gin.CreateTestContext(status)
	statusContext.Params = gin.Params{{Key: "id", Value: created.ID}}
	statusContext.Request = httptest.NewRequest(http.MethodPatch, "/api/hr/"+created.ID+"/status", strings.NewReader(`{"status":"on_leave"}`))
	handler.UpdateStatus(statusContext)
	if status.Code != http.StatusOK || !strings.Contains(status.Body.String(), `"status":"on_leave"`) {
		t.Fatalf("update employee status=%d body=%s", status.Code, status.Body.String())
	}

	list := httptest.NewRecorder()
	listContext, _ := gin.CreateTestContext(list)
	listContext.Request = httptest.NewRequest(http.MethodGet, "/api/hr", nil)
	handler.List(listContext)
	if list.Code != http.StatusOK || !strings.Contains(list.Body.String(), "Jamie Otieno") {
		t.Fatalf("list employees status=%d body=%s", list.Code, list.Body.String())
	}
}
