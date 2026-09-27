package testutil

import (
	"context"
	"testing"

	"pos-server/internal/platform/database"
)

func NewTestDatabase(t *testing.T) (*db.DB, string, string) {
	t.Helper()
	t.Setenv("SQLITE_PATH", ":memory:")

	testDB, err := db.Connect()
	if err != nil {
		t.Fatalf("connect test database: %v", err)
	}
	t.Cleanup(func() {
		if err := testDB.Close(); err != nil {
			t.Errorf("close test database: %v", err)
		}
	})
	if err := db.RunMigrations(testDB); err != nil {
		t.Fatalf("run test migrations: %v", err)
	}

	ctx := context.Background()
	var storeID, userID string
	if err := testDB.QueryRow(ctx, `SELECT id FROM stores LIMIT 1`).Scan(&storeID); err != nil {
		t.Fatalf("read test store: %v", err)
	}
	if err := testDB.QueryRow(ctx, `
		INSERT INTO users (name, email, password_hash, role, role_id, store_id, active)
		VALUES ('POS Test User', 'test-user@example.com', 'test-hash', 'admin',
			(SELECT id FROM roles WHERE name = 'admin'), ?1, 1)
		RETURNING id`, storeID).Scan(&userID); err != nil {
		t.Fatalf("create test user: %v", err)
	}
	return testDB, storeID, userID
}
