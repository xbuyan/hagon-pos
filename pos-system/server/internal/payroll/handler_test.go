package payroll

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"pos-server/internal/testutil"

	"github.com/gin-gonic/gin"
)

func TestPayrollDraftApprovalAndPaymentFlow(t *testing.T) {
	database, _, _ := testutil.NewTestDatabase(t)
	handler := &Handler{DB: database}
	gin.SetMode(gin.TestMode)

	create := httptest.NewRecorder()
	createContext, _ := gin.CreateTestContext(create)
	createContext.Request = httptest.NewRequest(http.MethodPost, "/api/payroll", strings.NewReader(`{"period":"2026-09","employee":"Jamie Otieno","gross_cents":10000,"allowances_cents":2000,"deductions_cents":1500}`))
	handler.Create(createContext)
	if create.Code != http.StatusCreated {
		t.Fatalf("create payroll run status=%d body=%s", create.Code, create.Body.String())
	}
	var run Run
	if err := json.Unmarshal(create.Body.Bytes(), &run); err != nil {
		t.Fatalf("decode payroll run: %v", err)
	}
	if run.NetCents != 10500 || run.Status != "draft" {
		t.Fatalf("unexpected payroll calculation/state: %#v", run)
	}

	paidBeforeApproval := httptest.NewRecorder()
	paidContext, _ := gin.CreateTestContext(paidBeforeApproval)
	paidContext.Params = gin.Params{{Key: "id", Value: run.ID}}
	paidContext.Request = httptest.NewRequest(http.MethodPatch, "/api/payroll/"+run.ID+"/status", strings.NewReader(`{"status":"paid","payment_reference":"PAY-100"}`))
	handler.UpdateStatus(paidContext)
	if paidBeforeApproval.Code != http.StatusConflict {
		t.Fatalf("paid before approval status=%d body=%s", paidBeforeApproval.Code, paidBeforeApproval.Body.String())
	}

	approve := httptest.NewRecorder()
	approveContext, _ := gin.CreateTestContext(approve)
	approveContext.Params = gin.Params{{Key: "id", Value: run.ID}}
	approveContext.Request = httptest.NewRequest(http.MethodPatch, "/api/payroll/"+run.ID+"/status", strings.NewReader(`{"status":"approved"}`))
	handler.UpdateStatus(approveContext)
	if approve.Code != http.StatusOK || !strings.Contains(approve.Body.String(), `"status":"approved"`) {
		t.Fatalf("approve payroll run status=%d body=%s", approve.Code, approve.Body.String())
	}

	payWithoutReference := httptest.NewRecorder()
	missingReferenceContext, _ := gin.CreateTestContext(payWithoutReference)
	missingReferenceContext.Params = gin.Params{{Key: "id", Value: run.ID}}
	missingReferenceContext.Request = httptest.NewRequest(http.MethodPatch, "/api/payroll/"+run.ID+"/status", strings.NewReader(`{"status":"paid"}`))
	handler.UpdateStatus(missingReferenceContext)
	if payWithoutReference.Code != http.StatusBadRequest {
		t.Fatalf("pay without reference status=%d body=%s", payWithoutReference.Code, payWithoutReference.Body.String())
	}

	pay := httptest.NewRecorder()
	payContext, _ := gin.CreateTestContext(pay)
	payContext.Params = gin.Params{{Key: "id", Value: run.ID}}
	payContext.Request = httptest.NewRequest(http.MethodPatch, "/api/payroll/"+run.ID+"/status", strings.NewReader(`{"status":"paid","payment_reference":"PAY-100"}`))
	handler.UpdateStatus(payContext)
	if pay.Code != http.StatusOK || !strings.Contains(pay.Body.String(), `"payment_reference":"PAY-100"`) {
		t.Fatalf("pay payroll run status=%d body=%s", pay.Code, pay.Body.String())
	}
}
