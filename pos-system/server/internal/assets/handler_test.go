package assets

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pos-server/internal/testutil"

	"github.com/gin-gonic/gin"
)

func TestCreateAssetPersistsConditionAndRemarks(t *testing.T) {
	database, _, _ := testutil.NewTestDatabase(t)
	gin.SetMode(gin.TestMode)
	recorder := httptest.NewRecorder()
	requestContext, _ := gin.CreateTestContext(recorder)
	requestContext.Request = httptest.NewRequest(http.MethodPost, "/api/assets", strings.NewReader(
		`{"name":"Workshop Generator","condition":"fair","remarks":"Oil leak observed; service scheduled","value_cents":250000}`,
	))
	(&Handler{DB: database}).Create(requestContext)
	if recorder.Code != http.StatusCreated {
		t.Fatalf("create asset status=%d body=%s", recorder.Code, recorder.Body.String())
	}
	var condition, remarks string
	if err := database.QueryRow(context.Background(), `SELECT condition, remarks FROM assets WHERE name = 'Workshop Generator'`).Scan(&condition, &remarks); err != nil {
		t.Fatalf("read asset condition: %v", err)
	}
	if condition != "fair" || remarks != "Oil leak observed; service scheduled" {
		t.Fatalf("condition=%q remarks=%q", condition, remarks)
	}
}