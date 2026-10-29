package maintenance

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	database "pos-server/internal/platform/database"
	"pos-server/internal/testutil"

	"github.com/gin-gonic/gin"
)

func TestMaintenanceMigrationRecreatesTablesForExistingDatabases(t *testing.T) {
	db, _, _ := testutil.NewTestDatabase(t)
	ctx := context.Background()
	for _, table := range []string{
		"maintenance_history",
		"maintenance_spare_parts",
		"maintenance_work_orders",
		"maintenance_requests",
		"maintenance_equipment",
	} {
		if _, err := db.Exec(ctx, "DROP TABLE "+table); err != nil {
			t.Fatalf("drop %s for upgrade simulation: %v", table, err)
		}
	}
	if _, err := db.Exec(ctx, `DELETE FROM schema_migrations WHERE name = '0011_maintenance_schema.sql'`); err != nil {
		t.Fatalf("reset maintenance migration record: %v", err)
	}
	if err := database.RunMigrations(db); err != nil {
		t.Fatalf("rerun maintenance schema migration: %v", err)
	}
	for _, table := range []string{
		"maintenance_equipment",
		"maintenance_requests",
		"maintenance_work_orders",
		"maintenance_spare_parts",
		"maintenance_history",
	} {
		var count int
		if err := db.QueryRow(ctx, `SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1`, table).Scan(&count); err != nil {
			t.Fatalf("check %s migration: %v", table, err)
		}
		if count != 1 {
			t.Errorf("table %s missing after migration", table)
		}
	}
}

func TestEquipmentAndAnalyticsFlow(t *testing.T) {
	database, _, _ := testutil.NewTestDatabase(t)
	handler := &Handler{DB: database}
	gin.SetMode(gin.TestMode)

	payload := `{
		"name": "Forklift 01",
		"category": "Equipment",
		"asset_type": "Machine",
		"model": "FL-100",
		"serial_number": "SN-901",
		"location": "Warehouse A",
		"status": "operational",
		"assigned_to": "Logistics"
	}`

	createRec := httptest.NewRecorder()
	createCtx, _ := gin.CreateTestContext(createRec)
	createCtx.Request = httptest.NewRequest(http.MethodPost, "/api/maintenance/equipment", strings.NewReader(payload))
	createCtx.Set("user_id", "test-user")
	createCtx.Set("role", "manager")
	handler.CreateEquipment(createCtx)
	if createRec.Code != http.StatusCreated {
		t.Fatalf("create equipment status=%d body=%s", createRec.Code, createRec.Body.String())
	}

	listRec := httptest.NewRecorder()
	listCtx, _ := gin.CreateTestContext(listRec)
	listCtx.Request = httptest.NewRequest(http.MethodGet, "/api/maintenance/equipment", nil)
	listCtx.Set("user_id", "test-user")
	listCtx.Set("role", "manager")
	handler.ListEquipment(listCtx)
	if listRec.Code != http.StatusOK {
		t.Fatalf("list equipment status=%d body=%s", listRec.Code, listRec.Body.String())
	}

	var equipment []Equipment
	if err := json.Unmarshal(listRec.Body.Bytes(), &equipment); err != nil {
		t.Fatalf("decode equipment list: %v", err)
	}
	if len(equipment) != 1 || equipment[0].Name != "Forklift 01" {
		t.Fatalf("unexpected equipment list: %#v", equipment)
	}

	analyticsRec := httptest.NewRecorder()
	analyticsCtx, _ := gin.CreateTestContext(analyticsRec)
	analyticsCtx.Request = httptest.NewRequest(http.MethodGet, "/api/maintenance/analytics", nil)
	analyticsCtx.Set("user_id", "test-user")
	analyticsCtx.Set("role", "manager")
	handler.Analytics(analyticsCtx)
	if analyticsRec.Code != http.StatusOK {
		t.Fatalf("analytics status=%d body=%s", analyticsRec.Code, analyticsRec.Body.String())
	}
}

func TestMaintenancePartsWorkOrderAndHistoryFlow(t *testing.T) {
	database, _, userID := testutil.NewTestDatabase(t)
	handler := &Handler{DB: database}
	gin.SetMode(gin.TestMode)

	equipmentRec := httptest.NewRecorder()
	equipmentCtx, _ := gin.CreateTestContext(equipmentRec)
	equipmentCtx.Request = httptest.NewRequest(http.MethodPost, "/api/maintenance/equipment", strings.NewReader(`{"name":"Van 02","category":"Fleet","asset_type":"vehicle"}`))
	equipmentCtx.Set("user_id", userID)
	handler.CreateEquipment(equipmentCtx)
	if equipmentRec.Code != http.StatusCreated {
		t.Fatalf("create equipment status=%d body=%s", equipmentRec.Code, equipmentRec.Body.String())
	}
	var equipment Equipment
	if err := json.Unmarshal(equipmentRec.Body.Bytes(), &equipment); err != nil {
		t.Fatalf("decode equipment: %v", err)
	}

	partRec := httptest.NewRecorder()
	partCtx, _ := gin.CreateTestContext(partRec)
	partCtx.Request = httptest.NewRequest(http.MethodPost, "/api/maintenance/spare-parts", strings.NewReader(`{"name":"Oil filter","qty_on_hand":4,"reorder_level":2,"unit_cost_cents":1800}`))
	handler.CreateSparePart(partCtx)
	if partRec.Code != http.StatusCreated {
		t.Fatalf("create unassigned spare part status=%d body=%s", partRec.Code, partRec.Body.String())
	}

	requestRec := httptest.NewRecorder()
	requestCtx, _ := gin.CreateTestContext(requestRec)
	requestCtx.Request = httptest.NewRequest(http.MethodPost, "/api/maintenance/requests", strings.NewReader(`{"title":"Inspect vehicle","request_type":"preventive","description":"Monthly service"}`))
	requestCtx.Set("user_id", userID)
	handler.CreateRequest(requestCtx)
	if requestRec.Code != http.StatusCreated {
		t.Fatalf("create unassigned request status=%d body=%s", requestRec.Code, requestRec.Body.String())
	}

	orderRec := httptest.NewRecorder()
	orderCtx, _ := gin.CreateTestContext(orderRec)
	orderCtx.Request = httptest.NewRequest(http.MethodPost, "/api/maintenance/work-orders", strings.NewReader(`{"equipment_id":"`+equipment.ID+`","work_type":"preventive","technician":"Alex"}`))
	handler.CreateWorkOrder(orderCtx)
	if orderRec.Code != http.StatusCreated {
		t.Fatalf("create work order status=%d body=%s", orderRec.Code, orderRec.Body.String())
	}
	var order WorkOrder
	if err := json.Unmarshal(orderRec.Body.Bytes(), &order); err != nil {
		t.Fatalf("decode work order: %v", err)
	}

	updateRec := httptest.NewRecorder()
	updateCtx, _ := gin.CreateTestContext(updateRec)
	updateCtx.Params = gin.Params{{Key: "id", Value: order.ID}}
	updateCtx.Request = httptest.NewRequest(http.MethodPatch, "/api/maintenance/work-orders/"+order.ID, strings.NewReader(`{"status":"completed","labour_cost_cents":5000,"parts_cost_cents":1800}`))
	handler.UpdateWorkOrder(updateCtx)
	if updateRec.Code != http.StatusOK {
		t.Fatalf("complete work order status=%d body=%s", updateRec.Code, updateRec.Body.String())
	}

	historyRec := httptest.NewRecorder()
	historyCtx, _ := gin.CreateTestContext(historyRec)
	historyCtx.Request = httptest.NewRequest(http.MethodGet, "/api/maintenance/history", nil)
	handler.ListHistory(historyCtx)
	if historyRec.Code != http.StatusOK || !strings.Contains(historyRec.Body.String(), "work_order_created") {
		t.Fatalf("list maintenance history status=%d body=%s", historyRec.Code, historyRec.Body.String())
	}

	partsRec := httptest.NewRecorder()
	partsCtx, _ := gin.CreateTestContext(partsRec)
	partsCtx.Request = httptest.NewRequest(http.MethodGet, "/api/maintenance/spare-parts", nil)
	handler.ListSpareParts(partsCtx)
	if partsRec.Code != http.StatusOK || !strings.Contains(partsRec.Body.String(), "Oil filter") {
		t.Fatalf("list spare parts status=%d body=%s", partsRec.Code, partsRec.Body.String())
	}
}
