package audit

import (
	"context"
	"encoding/json"
	"log"

	"pos-server/internal/platform/database"
)

// LogAudit inserts a record in audit_logs using the connection pool.
func LogAudit(ctx context.Context, db *db.DB, actorID string, action string, entity string, entityID string, diff map[string]interface{}) {
	diffJSON, err := json.Marshal(diff)
	if err != nil {
		log.Printf("failed to marshal audit log diff: %v", err)
		diffJSON = []byte("{}")
	}

	_, err = db.Exec(ctx, `
		INSERT INTO audit_logs (actor_id, action, entity, entity_id, diff)
		VALUES (NULLIF(?1, ''), ?2, ?3, NULLIF(?4, ''), ?5)`,
		actorID, action, entity, entityID, diffJSON)
	if err != nil {
		log.Printf("failed to write audit log: %v", err)
	}
}

// LogAuditTx inserts a record in audit_logs inside a transaction.
func LogAuditTx(ctx context.Context, tx *db.Tx, actorID string, action string, entity string, entityID string, diff map[string]interface{}) {
	diffJSON, err := json.Marshal(diff)
	if err != nil {
		log.Printf("failed to marshal audit log diff: %v", err)
		diffJSON = []byte("{}")
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO audit_logs (actor_id, action, entity, entity_id, diff)
		VALUES (NULLIF(?1, ''), ?2, ?3, NULLIF(?4, ''), ?5)`,
		actorID, action, entity, entityID, diffJSON)
	if err != nil {
		log.Printf("failed to write audit log inside tx: %v", err)
	}
}
