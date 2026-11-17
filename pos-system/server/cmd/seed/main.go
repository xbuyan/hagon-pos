// Run with: go run ./cmd/seed --email admin@example.com --password changeme --name "Owner"
// Creates the first admin account so you can log into the admin panel and
// start creating manager accounts from there.
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"unicode/utf8"

	"pos-server/internal/auth"
	"pos-server/internal/platform/config"
	"pos-server/internal/platform/database"
)

func main() {
	email := flag.String("email", "", "admin email")
	password := flag.String("password", "", "admin password (min 8 chars)")
	name := flag.String("name", "Admin", "admin display name")
	demoAccounts := flag.Bool("demo-accounts", false, "create the documented development staff accounts")
	demoPassword := flag.String("demo-password", "", "shared password for development staff accounts (min 8 chars)")
	flag.Parse()

	if *email == "" || *password == "" {
		log.Fatal("usage: go run ./cmd/seed --email you@example.com --password yourpassword")
	}
	if utf8.RuneCountInString(*password) < 8 {
		log.Fatal("password must be at least 8 characters")
	}

	config.LoadEnvFile()

	pool, err := db.Connect()
	if err != nil {
		log.Fatalf("db connect: %v", err)
	}
	defer pool.Close()

	if err := db.RunMigrations(pool); err != nil {
		log.Fatalf("migrations: %v", err)
	}

	hash, err := auth.HashPassword(*password)
	if err != nil {
		log.Fatalf("hash password: %v", err)
	}

	_, err = pool.Exec(context.Background(), `
		INSERT INTO users (name, email, password_hash, role, role_id, store_id)
		VALUES (?1, ?2, ?3, 'admin',
			(SELECT id FROM roles WHERE name = 'admin'),
			(SELECT id FROM stores ORDER BY created_at LIMIT 1))
		ON CONFLICT (email) DO UPDATE
		SET password_hash = EXCLUDED.password_hash,
			role_id = EXCLUDED.role_id,
			store_id = COALESCE(users.store_id, EXCLUDED.store_id)`,
		*name, *email, hash,
	)
	if err != nil {
		log.Fatalf("insert admin: %v", err)
	}

	log.Printf("admin account ready: %s", *email)

	if *demoAccounts {
		if utf8.RuneCountInString(*demoPassword) < 8 {
			log.Fatal("--demo-password must be at least 8 characters when --demo-accounts is set")
		}
		if err := seedDemoAccounts(pool, *demoPassword); err != nil {
			log.Fatalf("seed development staff accounts: %v", err)
		}
	}
}

func seedDemoAccounts(pool *db.DB, demoPassword string) error {
	accounts := []struct {
		name       string
		email      string
		role       string
		storedRole string
	}{
		{name: "Procurement Officer", email: "procurement@example.com", role: "procurement", storedRole: "procurement"},
		{name: "Store Manager", email: "manager@example.com", role: "manager", storedRole: "manager"},
		{name: "Sales Person", email: "sales@example.com", role: "cashier", storedRole: "cashier"},
		{name: "Quality Control Officer", email: "quality@example.com", role: "quality_control_officer", storedRole: "storekeeper"},
	}

	ctx := context.Background()
	var storeID string
	if err := pool.QueryRow(ctx, `SELECT id FROM stores ORDER BY created_at LIMIT 1`).Scan(&storeID); err != nil {
		return fmt.Errorf("find default store: %w", err)
	}

	hash, err := auth.HashPassword(demoPassword)
	if err != nil {
		return fmt.Errorf("hash development password: %w", err)
	}
	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin account transaction: %w", err)
	}
	defer tx.Rollback(ctx)

	for _, account := range accounts {
		var roleID string
		if err := tx.QueryRow(ctx, `SELECT id FROM roles WHERE name = ?1`, account.role).Scan(&roleID); err != nil {
			return fmt.Errorf("find role %q: %w", account.role, err)
		}
		_, err := tx.Exec(ctx, `
			INSERT INTO users (name, email, password_hash, role, role_id, store_id)
			VALUES (?1, ?2, ?3, ?4, ?5, ?6)
			ON CONFLICT (email) DO UPDATE SET
				name = EXCLUDED.name,
				password_hash = EXCLUDED.password_hash,
				role = EXCLUDED.role,
				role_id = EXCLUDED.role_id,
				store_id = EXCLUDED.store_id,
				status = 'active',
				active = 1`,
			account.name, account.email, hash, account.storedRole, roleID, storeID,
		)
		if err != nil {
			return fmt.Errorf("create account %s: %w", account.email, err)
		}
		log.Printf("development account ready: %s (%s)", account.email, account.role)
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit development accounts: %w", err)
	}
	return nil
}
