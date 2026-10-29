package db

import (
	"context"
	"database/sql"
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
	if storeCount != 1 || roleCount != 6 {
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

func TestManualLPOItemsAreNullableAndMigrationIsRepeatable(t *testing.T) {
	t.Setenv("SQLITE_PATH", ":memory:")

	database, err := Connect()
	if err != nil {
		t.Fatalf("Connect(): %v", err)
	}
	defer database.Close()

	if err := RunMigrations(database); err != nil {
		t.Fatalf("RunMigrations(): %v", err)
	}

	columns, err := database.Query(context.Background(), `PRAGMA table_info(lpo_items)`)
	if err != nil {
		t.Fatalf("inspect LPO item schema: %v", err)
	}
	productIDNullable := false
	itemNameRequired := false
	for columns.Next() {
		var cid, notNull, primaryKey int
		var name, columnType string
		var defaultValue sql.NullString
		if err := columns.Scan(&cid, &name, &columnType, &notNull, &defaultValue, &primaryKey); err != nil {
			columns.Close()
			t.Fatalf("scan LPO item schema: %v", err)
		}
		switch name {
		case "product_id":
			productIDNullable = notNull == 0
		case "item_name":
			itemNameRequired = notNull == 1
		}
	}
	if err := columns.Err(); err != nil {
		columns.Close()
		t.Fatalf("read LPO item schema: %v", err)
	}
	columns.Close()
	if !productIDNullable || !itemNameRequired {
		t.Fatalf("manual LPO schema: product_id nullable=%t, item_name required=%t", productIDNullable, itemNameRequired)
	}

	ctx := context.Background()
	var supplierID, userID, lpoID, productID string
	if err := database.QueryRow(ctx, `INSERT INTO suppliers (name) VALUES ('Migration test supplier') RETURNING id`).Scan(&supplierID); err != nil {
		t.Fatalf("insert supplier: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO users (name, email, password_hash, role, role_id, store_id)
		VALUES ('Migration Test Admin', 'migration-test@example.com', 'hash', 'admin',
			(SELECT id FROM roles WHERE name = 'admin'),
			(SELECT id FROM stores LIMIT 1))
		RETURNING id`,
	).Scan(&userID); err != nil {
		t.Fatalf("insert admin user: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO products (sku, name, price_cents)
		VALUES ('MIGRATION-LPO-1', 'Migration test catalog item', 100)
		RETURNING id`,
	).Scan(&productID); err != nil {
		t.Fatalf("insert product: %v", err)
	}
	if err := database.QueryRow(ctx, `
		INSERT INTO local_purchase_orders (supplier_id, status, total_amount, created_by, lpo_number)
		VALUES (?1, 'draft', 200, ?2, 'LPO-TEST-MIGRATION')
		RETURNING id`,
		supplierID, userID,
	).Scan(&lpoID); err != nil {
		t.Fatalf("insert LPO: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO lpo_items (lpo_id, product_id, item_name, quantity_ordered, unit_cost, line_total)
		VALUES (?1, ?2, 'Migration test catalog item', 2, 100, 200)`,
		lpoID, productID,
	); err != nil {
		t.Fatalf("insert catalog LPO item: %v", err)
	}
	if _, err := database.Exec(ctx, `
		INSERT INTO lpo_items (lpo_id, product_id, item_name, quantity_ordered, unit_cost, line_total)
		VALUES (?1, NULL, 'One-off manual delivery fee', 1, 50, 50)`,
		lpoID,
	); err != nil {
		t.Fatalf("insert manual LPO item: %v", err)
	}

	if err := RunMigrations(database); err != nil {
		t.Fatalf("repeat RunMigrations(): %v", err)
	}
	var itemCount int
	if err := database.QueryRow(ctx, `SELECT COUNT(*) FROM lpo_items WHERE lpo_id = ?1`, lpoID).Scan(&itemCount); err != nil {
		t.Fatalf("count preserved LPO items: %v", err)
	}
	if itemCount != 2 {
		t.Fatalf("preserved LPO item count = %d, want 2", itemCount)
	}
}
