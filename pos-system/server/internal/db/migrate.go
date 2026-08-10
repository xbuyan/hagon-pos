package db

import (
	"context"
	"embed"
	"io/fs"
	"log"
	"sort"

	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed migrations_files/*.sql
var embeddedMigrations embed.FS

// RunMigrations applies every .sql file under migrations_files in filename order.
// It is idempotent: every statement uses IF NOT EXISTS / ON CONFLICT guards.
func RunMigrations(pool *pgxpool.Pool) error {
	entries, err := fs.Glob(embeddedMigrations, "migrations_files/*.sql")
	if err != nil {
		return err
	}
	sort.Strings(entries)

	for _, entry := range entries {
		content, err := embeddedMigrations.ReadFile(entry)
		if err != nil {
			return err
		}
		if _, err := pool.Exec(context.Background(), string(content)); err != nil {
			return err
		}
		log.Printf("applied migration: %s", entry)
	}
	return nil
}
