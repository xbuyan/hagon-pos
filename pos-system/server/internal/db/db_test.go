package db

import (
	"context"
	"testing"
	"time"
)

func TestSQLiteConnectAndMigrations(t *testing.T) {
	t.Setenv("SQLITE_PATH", ":memory:")

	database, err := Connect()
	if err != nil {
		t.Fatalf("Connect(): %v", err)
	}
	defer database.Close()

	if err := RunMigrations(database); err != nil {
		t.Fatalf("RunMigrations(): %v", err)
	}
	if err := RunMigrations(database); err != nil {
		t.Fatalf("second RunMigrations(): %v", err)
	}

	var storeCount, roleCount int
	if err := database.QueryRow(context.Background(), `SELECT COUNT(*) FROM stores`).Scan(&storeCount); err != nil {
		t.Fatalf("count stores: %v", err)
	}
	if err := database.QueryRow(context.Background(), `SELECT COUNT(*) FROM roles`).Scan(&roleCount); err != nil {
		t.Fatalf("count roles: %v", err)
	}
	if storeCount != 1 || roleCount != 5 {
		t.Fatalf("unexpected seeded lookup rows: stores=%d roles=%d", storeCount, roleCount)
	}

	var id string
	err = database.QueryRow(context.Background(), `
		INSERT INTO users (name, email, password_hash, role, role_id, store_id)
		VALUES (?1, ?2, ?3, ?4,
			(SELECT id FROM roles WHERE name = 'admin'),
			(SELECT id FROM stores LIMIT 1))
		RETURNING id`,
		"Test Admin", "sqlite-test@example.com", "hash", "admin",
	).Scan(&id)
	if err != nil {
		t.Fatalf("insert user with numbered SQLite parameters: %v", err)
	}
	if id == "" {
		t.Fatal("expected SQLite-generated user ID")
	}

	tx, err := database.Begin(context.Background())
	if err != nil {
		t.Fatalf("Begin(): %v", err)
	}
	if _, err := tx.Exec(context.Background(), `UPDATE users SET status = 'inactive' WHERE id = ?1`, id); err != nil {
		_ = tx.Rollback(context.Background())
		t.Fatalf("transaction update: %v", err)
	}
	if err := tx.Commit(context.Background()); err != nil {
		t.Fatalf("Commit(): %v", err)
	}

	var status string
	if err := database.QueryRow(context.Background(), `SELECT status FROM users WHERE id = ?1`, id).Scan(&status); err != nil {
		t.Fatalf("read committed update: %v", err)
	}
	if status != "inactive" {
		t.Fatalf("status = %q, want inactive", status)
	}

	var createdAt time.Time
	if err := database.QueryRow(context.Background(), `SELECT created_at FROM users WHERE id = ?1`, id).Scan(&createdAt); err != nil {
		t.Fatalf("scan SQLite timestamp: %v", err)
	}
}
