package migrations

import "embed"

// FS embeds the SQL migrations so they remain available from any working directory.
//
//go:embed *.sql
var FS embed.FS
