package db

import (
	"context"
	"fmt"
	"io/fs"
	"log"
	"sort"
	"strings"

	"pos-server/migrations"
)

// RunMigrations applies the embedded SQLite schema in filename order.
func RunMigrations(database *DB) error {
	entries, err := fs.Glob(migrations.FS, "*.sql")
	if err != nil {
		return err
	}
	sort.Strings(entries)

	for _, entry := range entries {
		content, err := migrations.FS.ReadFile(entry)
		if err != nil {
			return err
		}
		for _, statement := range strings.Split(string(content), ";") {
			statement = strings.TrimSpace(statement)
			if statement == "" {
				continue
			}
			if _, err := database.Exec(context.Background(), statement); err != nil {
				return fmt.Errorf("%s: %w", entry, err)
			}
		}
		log.Printf("applied migration: %s", entry)
	}
	return nil
}
