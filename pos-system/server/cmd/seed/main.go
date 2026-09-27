// Run with: go run ./cmd/seed --email admin@example.com --password changeme --name "Owner"
// Creates the first admin account so you can log into the admin panel and
// start creating manager accounts from there.
package main

import (
	"context"
	"flag"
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
}
