package users

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pos-server/internal/auth"
	"pos-server/internal/testutil"

	"github.com/gin-gonic/gin"
)

func TestAdminCanAssignQualityControlOfficerRole(t *testing.T) {
	database, storeID, adminID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var roleID string
	if err := database.QueryRow(ctx, `SELECT id FROM roles WHERE name = 'quality_control_officer'`).Scan(&roleID); err != nil {
		t.Fatalf("load quality role: %v", err)
	}

	gin.SetMode(gin.TestMode)
	createResponse := httptest.NewRecorder()
	createContext, _ := gin.CreateTestContext(createResponse)
	createContext.Request = httptest.NewRequest(http.MethodPost, "/api/users", strings.NewReader(
		`{"name":"Quality Officer","email":"quality-officer@example.com","password":"quality-password","role_id":"`+roleID+`","store_id":"`+storeID+`"}`,
	))
	createContext.Set("user_id", adminID)
	(&UserHandler{DB: database}).Create(createContext)
	if createResponse.Code != http.StatusCreated {
		t.Fatalf("create QC user status=%d body=%s", createResponse.Code, createResponse.Body.String())
	}

	var storedRole, assignedRole string
	if err := database.QueryRow(ctx, `
		SELECT u.role, r.name FROM users u JOIN roles r ON r.id = u.role_id
		WHERE u.email = 'quality-officer@example.com'`).Scan(&storedRole, &assignedRole); err != nil {
		t.Fatalf("read assigned QC user: %v", err)
	}
	if storedRole != "storekeeper" || assignedRole != "quality_control_officer" {
		t.Fatalf("stored role=%q assigned role=%q, want legacy storekeeper and quality_control_officer", storedRole, assignedRole)
	}

	loginResponse := httptest.NewRecorder()
	loginContext, _ := gin.CreateTestContext(loginResponse)
	loginContext.Request = httptest.NewRequest(http.MethodPost, "/api/auth/login", strings.NewReader(
		`{"email":"quality-officer@example.com","password":"quality-password"}`,
	))
	(&auth.AuthHandler{DB: database}).Login(loginContext)
	if loginResponse.Code != http.StatusOK {
		t.Fatalf("QC login status=%d body=%s", loginResponse.Code, loginResponse.Body.String())
	}
	var loginResult struct {
		User struct {
			Role string `json:"role"`
		} `json:"user"`
	}
	if err := json.Unmarshal(loginResponse.Body.Bytes(), &loginResult); err != nil {
		t.Fatalf("decode QC login response: %v", err)
	}
	if loginResult.User.Role != "quality_control_officer" {
		t.Fatalf("login role=%q, want quality_control_officer", loginResult.User.Role)
	}
}
