package db

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	_ "modernc.org/sqlite"
)

// DB keeps the existing context-aware query API while using database/sql.
type DB struct {
	*sql.DB
}

// Tx is a context-aware wrapper around a database/sql transaction.
type Tx struct {
	*sql.Tx
}

type Result struct {
	rowsAffected int64
}

func (result Result) RowsAffected() int64 {
	return result.rowsAffected
}

func Connect() (*DB, error) {
	path := strings.TrimSpace(os.Getenv("SQLITE_PATH"))
	if path == "" {
		path = "./data/pos.db"
	}
	if path != ":memory:" && !strings.HasPrefix(path, "file:") {
		if !filepath.IsAbs(path) {
			path = filepath.Clean(path)
		}
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			return nil, fmt.Errorf("create SQLite data directory: %w", err)
		}
	}

	dsn := path
	if path != ":memory:" {
		separator := "?"
		if strings.Contains(path, "?") {
			separator = "&"
		}
		dsn += separator + "_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)"
	}
	if path != ":memory:" && !strings.HasPrefix(path, "file:") {
		dsn = filepath.ToSlash(dsn)
	}
	sqlDB, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open SQLite database: %w", err)
	}
	// A single connection serializes transactions and avoids SQLite write-lock
	// races where the previous backend relied on row-level locks.
	sqlDB.SetMaxOpenConns(1)
	sqlDB.SetMaxIdleConns(1)
	if err := sqlDB.Ping(); err != nil {
		sqlDB.Close()
		return nil, fmt.Errorf("connect to SQLite database: %w", err)
	}
	if _, err := sqlDB.Exec("PRAGMA foreign_keys = ON"); err != nil {
		sqlDB.Close()
		return nil, fmt.Errorf("enable SQLite foreign keys: %w", err)
	}
	return &DB{DB: sqlDB}, nil
}

func (db *DB) Exec(ctx context.Context, query string, args ...any) (Result, error) {
	result, err := db.DB.ExecContext(ctx, query, args...)
	if err != nil {
		return Result{}, err
	}
	affected, err := result.RowsAffected()
	return Result{rowsAffected: affected}, err
}

func (db *DB) Query(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	return db.DB.QueryContext(ctx, query, args...)
}

func (db *DB) QueryRow(ctx context.Context, query string, args ...any) *sql.Row {
	return db.DB.QueryRowContext(ctx, query, args...)
}

func (db *DB) Begin(ctx context.Context) (*Tx, error) {
	tx, err := db.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	return &Tx{Tx: tx}, nil
}

func (tx *Tx) Exec(ctx context.Context, query string, args ...any) (Result, error) {
	result, err := tx.Tx.ExecContext(ctx, query, args...)
	if err != nil {
		return Result{}, err
	}
	affected, err := result.RowsAffected()
	return Result{rowsAffected: affected}, err
}

func (tx *Tx) Query(ctx context.Context, query string, args ...any) (*sql.Rows, error) {
	return tx.Tx.QueryContext(ctx, query, args...)
}

func (tx *Tx) QueryRow(ctx context.Context, query string, args ...any) *sql.Row {
	return tx.Tx.QueryRowContext(ctx, query, args...)
}

func (tx *Tx) Commit(_ context.Context) error {
	return tx.Tx.Commit()
}

func (tx *Tx) Rollback(_ context.Context) error {
	return tx.Tx.Rollback()
}

func IsUniqueViolation(err error) bool {
	return err != nil && strings.Contains(strings.ToLower(err.Error()), "unique constraint failed")
}
