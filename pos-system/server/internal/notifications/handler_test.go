package notifications

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"
	"pos-server/internal/testutil"
)

func invokeHandler(t *testing.T, handler gin.HandlerFunc, method, path, userID string) *httptest.ResponseRecorder {
	t.Helper()
	recorder := httptest.NewRecorder()
	context, _ := gin.CreateTestContext(recorder)
	context.Request = httptest.NewRequest(method, path, nil)
	context.Set("user_id", userID)
	handler(context)
	return recorder
}

func TestNotificationListIsUserScopedAndCanMarkRead(t *testing.T) {
	database, storeID, userID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var otherUserID string
	if err := database.QueryRow(ctx, `
		INSERT INTO users (name, email, password_hash, role, role_id, store_id, active)
		VALUES ('Other User', 'other-notifications@example.com', 'hash', 'manager',
			(SELECT id FROM roles WHERE name = 'manager'), ?1, 1)
		RETURNING id`, storeID).Scan(&otherUserID); err != nil {
		t.Fatalf("create second user: %v", err)
	}
	if err := NotifyUser(ctx, database, userID, LowStock, "Low stock", "Tea is below reorder level.", "/stock"); err != nil {
		t.Fatalf("create user's notification: %v", err)
	}
	if err := NotifyUser(ctx, database, otherUserID, Refund, "Refund", "A refund was processed.", "/invoices"); err != nil {
		t.Fatalf("create other user's notification: %v", err)
	}

	handler := &Handler{DB: database}
	gin.SetMode(gin.TestMode)
	listed := invokeHandler(t, handler.List, http.MethodGet, "/api/notifications", userID)
	if listed.Code != http.StatusOK {
		t.Fatalf("list status=%d body=%s", listed.Code, listed.Body.String())
	}
	var items []Notification
	if err := json.Unmarshal(listed.Body.Bytes(), &items); err != nil {
		t.Fatalf("decode list: %v", err)
	}
	if len(items) != 1 || items[0].Category != LowStock || items[0].ReadAt != nil {
		t.Fatalf("unexpected notification list: %+v", items)
	}

	count := invokeHandler(t, handler.UnreadCount, http.MethodGet, "/api/notifications/unread-count", userID)
	if count.Code != http.StatusOK || count.Body.String() != `{"unread_count":1}` {
		t.Fatalf("unread count status=%d body=%s", count.Code, count.Body.String())
	}
	readResponse := httptest.NewRecorder()
	readContext, _ := gin.CreateTestContext(readResponse)
	readContext.Request = httptest.NewRequest(http.MethodPatch, "/api/notifications/"+items[0].ID+"/read", nil)
	readContext.Params = gin.Params{{Key: "id", Value: items[0].ID}}
	readContext.Set("user_id", userID)
	handler.MarkRead(readContext)
	if readResponse.Code != http.StatusNoContent {
		t.Fatalf("mark read status=%d body=%s", readResponse.Code, readResponse.Body.String())
	}
	count = invokeHandler(t, handler.UnreadCount, http.MethodGet, "/api/notifications/unread-count", userID)
	if count.Code != http.StatusOK || count.Body.String() != `{"unread_count":0}` {
		t.Fatalf("updated unread count status=%d body=%s", count.Code, count.Body.String())
	}
	unread := invokeHandler(t, handler.List, http.MethodGet, "/api/notifications?unread_only=true", userID)
	if unread.Code != http.StatusOK || unread.Body.String() != "[]" {
		t.Fatalf("unread notifications after marking read status=%d body=%s", unread.Code, unread.Body.String())
	}
	var storedCount, readCount int
	if err := database.QueryRow(ctx, `
		SELECT COUNT(*), COUNT(read_at) FROM notifications WHERE recipient_id = ?1`, userID,
	).Scan(&storedCount, &readCount); err != nil {
		t.Fatalf("verify read notification remains stored: %v", err)
	}
	if storedCount != 1 || readCount != 1 {
		t.Fatalf("stored notifications=%d read notifications=%d; want 1 and 1", storedCount, readCount)
	}
}

func TestNotifyRolesSendsOnlyToActiveUsersInRequestedRoles(t *testing.T) {
	database, storeID, adminID := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var managerID string
	if err := database.QueryRow(ctx, `
		INSERT INTO users (name, email, password_hash, role, role_id, store_id, active)
		VALUES ('Manager', 'manager-notification@example.com', 'hash', 'manager',
			(SELECT id FROM roles WHERE name = 'manager'), ?1, 1)
		RETURNING id`, storeID).Scan(&managerID); err != nil {
		t.Fatalf("create manager: %v", err)
	}
	if err := NotifyRoles(ctx, database, []string{"admin"}, PurchaseApproval, "Approval needed", "Review a purchase request.", "/procurement"); err != nil {
		t.Fatalf("notify admins: %v", err)
	}
	var adminCount, managerCount int
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE recipient_id = ?1`, adminID).Scan(&adminCount); err != nil {
		t.Fatalf("count admin notifications: %v", err)
	}
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE recipient_id = ?1`, managerID).Scan(&managerCount); err != nil {
		t.Fatalf("count manager notifications: %v", err)
	}
	if adminCount != 1 || managerCount != 0 {
		t.Fatalf("notifications sent to admin=%d manager=%d; want 1 and 0", adminCount, managerCount)
	}
}

func TestNotifyRolesResolvesQualityRoleFromRoleID(t *testing.T) {
	database, storeID, _ := testutil.NewTestDatabase(t)
	ctx := context.Background()
	var qualityUserID string
	if err := database.QueryRow(ctx, `
		INSERT INTO users (name, email, password_hash, role, role_id, store_id)
		VALUES ('Quality Officer', 'quality-notification@example.com', 'hash', 'storekeeper',
			(SELECT id FROM roles WHERE name = 'quality_control_officer'), ?1)
		RETURNING id`, storeID).Scan(&qualityUserID); err != nil {
		t.Fatalf("create quality officer: %v", err)
	}
	if err := NotifyRoles(ctx, database, []string{"quality_control_officer"}, Supplier,
		"Low-stock order recorded", "Confirm the supplier received the order.", "/procurement"); err != nil {
		t.Fatalf("notify quality officers: %v", err)
	}
	var notificationCount int
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM notifications WHERE recipient_id = ?1`, qualityUserID).Scan(&notificationCount); err != nil {
		t.Fatalf("count quality officer notifications: %v", err)
	}
	if notificationCount != 1 {
		t.Fatalf("quality officer notifications=%d; want 1", notificationCount)
	}
}
