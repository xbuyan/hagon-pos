package pos

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/gin-gonic/gin"
	"pos-server/internal/platform/database"
)

type CashRegisterHandler struct {
	DB *db.DB
}

type tillRequest struct {
	TerminalID        string `json:"terminal_id"`
	DeviceID          string `json:"device_id"`
	OpeningFloatCents int64  `json:"opening_float_cents"`
	CountedCashCents  *int64 `json:"counted_cash_cents"`
	AmountCents       int64  `json:"amount_cents"`
	Reason            string `json:"reason"`
	Notes             string `json:"notes"`
	MovementType      string `json:"movement_type"`
}

type tillSessionResponse struct {
	ID                string                 `json:"id"`
	TerminalID        string                 `json:"terminal_id"`
	DeviceID          string                 `json:"device_id"`
	CashierID         string                 `json:"cashier_id"`
	CashierName       string                 `json:"cashier_name"`
	Status            string                 `json:"status"`
	OpenedAt          string                 `json:"opened_at"`
	ClosedAt          *string                `json:"closed_at,omitempty"`
	OpeningFloatCents int64                  `json:"opening_float_cents"`
	CashSalesCents    int64                  `json:"cash_sales_cents"`
	CashRefundsCents  int64                  `json:"cash_refunds_cents"`
	CashInCents       int64                  `json:"cash_in_cents"`
	CashOutCents      int64                  `json:"cash_out_cents"`
	ExpectedCashCents int64                  `json:"expected_cash_cents"`
	CountedCashCents  *int64                 `json:"counted_cash_cents,omitempty"`
	VarianceCents     *int64                 `json:"variance_cents,omitempty"`
	Notes             string                 `json:"notes,omitempty"`
	Movements         []tillMovementResponse `json:"movements"`
}

type tillMovementResponse struct {
	ID          string `json:"id"`
	Type        string `json:"type"`
	AmountCents int64  `json:"amount_cents"`
	Reason      string `json:"reason"`
	CreatedAt   string `json:"created_at"`
	CreatedBy   string `json:"created_by"`
}

func (h *CashRegisterHandler) Active(c *gin.Context) {
	userID, ok := authenticatedUserID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	terminalID := strings.TrimSpace(c.Query("terminal_id"))
	if terminalID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "terminal_id is required"})
		return
	}
	storeID, err := h.storeForUser(c.Request.Context(), userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not resolve user's store"})
		return
	}
	session, err := h.loadSession(c.Request.Context(), "", storeID, terminalID, true)
	if errors.Is(err, sql.ErrNoRows) {
		c.JSON(http.StatusOK, gin.H{"session": nil})
		return
	}
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load till session"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"session": session})
}

func (h *CashRegisterHandler) Open(c *gin.Context) {
	userID, ok := authenticatedUserID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	var req tillRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	req.TerminalID = strings.TrimSpace(req.TerminalID)
	req.DeviceID = strings.TrimSpace(req.DeviceID)
	if req.TerminalID == "" || req.DeviceID == "" || req.OpeningFloatCents < 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "terminal, device, and non-negative opening float are required"})
		return
	}
	ctx := c.Request.Context()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not start till session"})
		return
	}
	defer tx.Rollback(ctx)
	storeID, err := userStoreTx(ctx, tx, userID)
	if err != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "assign this user to a store before opening a till"})
		return
	}
	var sessionID string
	if err := tx.QueryRow(ctx, `
		INSERT INTO till_sessions (store_id, terminal_id, device_id, cashier_id, status, opening_float_cents)
		VALUES (?1, ?2, ?3, ?4, 'OPEN', ?5) RETURNING id`,
		storeID, req.TerminalID, req.DeviceID, userID, req.OpeningFloatCents).Scan(&sessionID); err != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "this terminal already has an open till"})
		return
	}
	if req.OpeningFloatCents > 0 {
		if _, err := tx.Exec(ctx, `
			INSERT INTO till_movements (till_session_id, movement_type, amount_cents, reason, created_by)
			VALUES (?1, 'OPENING_FLOAT', ?2, 'Opening cash float', ?3)`,
			sessionID, req.OpeningFloatCents, userID); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not record opening float"})
			return
		}
	}
	if err := recordTillAudit(ctx, tx, userID, "open", sessionID, map[string]any{
		"terminal_id": req.TerminalID, "opening_float_cents": req.OpeningFloatCents,
	}); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not audit till opening"})
		return
	}
	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not commit till session"})
		return
	}
	session, err := h.loadSession(ctx, sessionID, storeID, req.TerminalID, false)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "till opened but could not be loaded"})
		return
	}
	c.JSON(http.StatusCreated, session)
}

func (h *CashRegisterHandler) Movement(c *gin.Context) {
	userID, ok := authenticatedUserID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	var req tillRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	req.MovementType = strings.TrimSpace(req.MovementType)
	req.Reason = strings.TrimSpace(req.Reason)
	if !validTillMovement(req.MovementType) || req.AmountCents <= 0 || req.Reason == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "valid movement type, positive amount, and reason are required"})
		return
	}
	ctx := c.Request.Context()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not record till movement"})
		return
	}
	defer tx.Rollback(ctx)
	storeID, err := userStoreTx(ctx, tx, userID)
	if err != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "assign this user to a store before recording till movements"})
		return
	}
	var sessionID string
	var openingFloat, cashSales, cashRefunds, cashIn, cashOut int64
	err = tx.QueryRow(ctx, `
		SELECT ts.id, ts.opening_float_cents,
			COALESCE((SELECT SUM(tsc.amount_cents) FROM till_sale_cash tsc JOIN sales s ON s.id = tsc.sale_id
				WHERE tsc.till_session_id = ts.id AND s.status = 'completed'), 0),
			-COALESCE((SELECT SUM(srp.amount_cents) FROM sale_return_payments srp
				WHERE srp.till_session_id = ts.id AND srp.method = 'cash'), 0),
			COALESCE((SELECT SUM(amount_cents) FROM till_movements WHERE till_session_id = ts.id AND movement_type = 'CASH_IN'), 0),
			COALESCE((SELECT SUM(amount_cents) FROM till_movements WHERE till_session_id = ts.id
				AND movement_type IN ('CASH_OUT', 'PETTY_CASH', 'CASH_DROP')), 0)
		FROM till_sessions ts WHERE ts.store_id = ?1 AND ts.terminal_id = ?2 AND ts.status = 'OPEN'`,
		storeID, strings.TrimSpace(c.Param("terminal"))).Scan(&sessionID, &openingFloat, &cashSales, &cashRefunds, &cashIn, &cashOut)
	if err != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "no open till exists for this terminal"})
		return
	}
	expected := openingFloat + cashSales + cashRefunds + cashIn - cashOut
	if req.MovementType != "CASH_IN" && req.AmountCents > expected {
		c.JSON(http.StatusConflict, gin.H{"error": "cash out exceeds expected drawer balance"})
		return
	}
	if _, err := tx.Exec(ctx, `
		INSERT INTO till_movements (till_session_id, movement_type, amount_cents, reason, created_by)
		VALUES (?1, ?2, ?3, ?4, ?5)`,
		sessionID, req.MovementType, req.AmountCents, req.Reason, userID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not save till movement"})
		return
	}
	if err := recordTillAudit(ctx, tx, userID, "cash_movement", sessionID, map[string]any{
		"type": req.MovementType, "amount_cents": req.AmountCents, "reason": req.Reason,
	}); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not audit till movement"})
		return
	}
	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not commit till movement"})
		return
	}
	session, err := h.loadSession(ctx, sessionID, storeID, strings.TrimSpace(c.Param("terminal")), false)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "movement saved but till could not be reloaded"})
		return
	}
	c.JSON(http.StatusOK, session)
}

func (h *CashRegisterHandler) Close(c *gin.Context) {
	userID, ok := authenticatedUserID(c)
	if !ok {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	var req tillRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.CountedCashCents == nil || *req.CountedCashCents < 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "counted_cash_cents must be non-negative"})
		return
	}
	ctx := c.Request.Context()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not close till"})
		return
	}
	defer tx.Rollback(ctx)
	storeID, err := userStoreTx(ctx, tx, userID)
	if err != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "assign this user to a store before closing a till"})
		return
	}
	sessionID := strings.TrimSpace(c.Param("id"))
	var expected int64
	err = tx.QueryRow(ctx, `
		SELECT ts.opening_float_cents
			+ COALESCE((SELECT SUM(tsc.amount_cents) FROM till_sale_cash tsc JOIN sales s ON s.id = tsc.sale_id
				WHERE tsc.till_session_id = ts.id AND s.status = 'completed'), 0)
			- COALESCE((SELECT SUM(srp.amount_cents) FROM sale_return_payments srp
				WHERE srp.till_session_id = ts.id AND srp.method = 'cash'), 0)
			+ COALESCE((SELECT SUM(amount_cents) FROM till_movements WHERE till_session_id = ts.id AND movement_type = 'CASH_IN'), 0)
			- COALESCE((SELECT SUM(amount_cents) FROM till_movements WHERE till_session_id = ts.id
				AND movement_type IN ('CASH_OUT', 'PETTY_CASH', 'CASH_DROP')), 0)
		FROM till_sessions ts
		WHERE ts.id = ?1 AND ts.store_id = ?2 AND ts.status = 'OPEN'
			AND (ts.cashier_id = ?3 OR ?4 = 'admin' OR ?4 = 'manager')`,
		sessionID, storeID, userID, roleFromContext(c)).Scan(&expected)
	if err != nil {
		c.JSON(http.StatusConflict, gin.H{"error": "till is not open or you are not authorized to close it"})
		return
	}
	var variance int64 = *req.CountedCashCents - expected
	if _, err := tx.Exec(ctx, `
		UPDATE till_sessions SET status = 'CLOSED', closed_at = CURRENT_TIMESTAMP,
			counted_cash_cents = ?1, variance_cents = ?2, notes = NULLIF(?3, '')
		WHERE id = ?4 AND status = 'OPEN'`,
		*req.CountedCashCents, variance, strings.TrimSpace(req.Notes), sessionID); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not save till close"})
		return
	}
	if err := recordTillAudit(ctx, tx, userID, "close", sessionID, map[string]any{
		"expected_cash_cents": expected, "counted_cash_cents": *req.CountedCashCents,
		"variance_cents": variance,
	}); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not audit till close"})
		return
	}
	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not commit till close"})
		return
	}
	session, err := h.loadSession(ctx, sessionID, storeID, "", false)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "till closed but could not be loaded"})
		return
	}
	c.JSON(http.StatusOK, session)
}

func (h *CashRegisterHandler) storeForUser(ctx context.Context, userID string) (string, error) {
	var storeID string
	err := h.DB.QueryRow(ctx, `SELECT COALESCE(store_id, '') FROM users WHERE id = ?1 AND active = 1`, userID).Scan(&storeID)
	if err != nil {
		return "", err
	}
	if storeID == "" {
		return "", errors.New("user has no assigned store")
	}
	return storeID, nil
}

func userStoreTx(ctx context.Context, tx *db.Tx, userID string) (string, error) {
	var storeID string
	err := tx.QueryRow(ctx, `SELECT COALESCE(store_id, '') FROM users WHERE id = ?1 AND active = 1`, userID).Scan(&storeID)
	if err != nil {
		return "", err
	}
	if storeID == "" {
		return "", errors.New("user has no assigned store")
	}
	return storeID, nil
}

func recordTillAudit(ctx context.Context, tx *db.Tx, userID, action, sessionID string, details map[string]any) error {
	diff, err := json.Marshal(details)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO audit_logs (actor_id, action, entity, entity_id, diff)
		VALUES (?1, ?2, 'till_session', ?3, ?4)`,
		userID, action, sessionID, string(diff))
	return err
}

func authenticatedUserID(c *gin.Context) (string, bool) {
	value, exists := c.Get("user_id")
	userID, ok := value.(string)
	return userID, exists && ok && strings.TrimSpace(userID) != ""
}

func roleFromContext(c *gin.Context) string {
	role, _ := c.Get("role")
	value, _ := role.(string)
	return value
}

func validTillMovement(value string) bool {
	switch value {
	case "CASH_IN", "CASH_OUT", "PETTY_CASH", "CASH_DROP":
		return true
	default:
		return false
	}
}

func (h *CashRegisterHandler) loadSession(ctx context.Context, sessionID, storeID, terminalID string, openOnly bool) (tillSessionResponse, error) {
	query := `
		SELECT ts.id, ts.terminal_id, ts.device_id, ts.cashier_id, u.name, ts.status,
		       ts.opened_at, ts.closed_at, ts.opening_float_cents,
		       COALESCE((SELECT SUM(tsc.amount_cents) FROM till_sale_cash tsc JOIN sales s ON s.id = tsc.sale_id
		           WHERE tsc.till_session_id = ts.id AND s.status = 'completed'), 0),
		       -COALESCE((SELECT SUM(srp.amount_cents) FROM sale_return_payments srp
		           WHERE srp.till_session_id = ts.id AND srp.method = 'cash'), 0),
		       COALESCE((SELECT SUM(amount_cents) FROM till_movements WHERE till_session_id = ts.id AND movement_type = 'CASH_IN'), 0),
		       COALESCE((SELECT SUM(amount_cents) FROM till_movements WHERE till_session_id = ts.id
		           AND movement_type IN ('CASH_OUT', 'PETTY_CASH', 'CASH_DROP')), 0),
		       ts.counted_cash_cents, ts.variance_cents, COALESCE(ts.notes, '')
		FROM till_sessions ts JOIN users u ON u.id = ts.cashier_id
		WHERE ts.store_id = ?1`
	args := []any{storeID}
	if sessionID != "" {
		query += ` AND ts.id = ?2`
		args = append(args, sessionID)
	} else if terminalID != "" {
		query += ` AND ts.terminal_id = ?2`
		args = append(args, terminalID)
	}
	if openOnly {
		query += ` AND ts.status = 'OPEN'`
	}
	query += ` ORDER BY ts.opened_at DESC LIMIT 1`

	var session tillSessionResponse
	var closedAt sql.NullString
	var counted, variance sql.NullInt64
	if err := h.DB.QueryRow(ctx, query, args...).Scan(
		&session.ID, &session.TerminalID, &session.DeviceID, &session.CashierID, &session.CashierName,
		&session.Status, &session.OpenedAt, &closedAt, &session.OpeningFloatCents,
		&session.CashSalesCents, &session.CashRefundsCents, &session.CashInCents, &session.CashOutCents,
		&counted, &variance, &session.Notes,
	); err != nil {
		return session, err
	}
	session.ExpectedCashCents = session.OpeningFloatCents + session.CashSalesCents +
		session.CashRefundsCents + session.CashInCents - session.CashOutCents
	if closedAt.Valid {
		session.ClosedAt = &closedAt.String
	}
	if counted.Valid {
		session.CountedCashCents = &counted.Int64
	}
	if variance.Valid {
		session.VarianceCents = &variance.Int64
	}
	rows, err := h.DB.Query(ctx, `
		SELECT tm.id, tm.movement_type, tm.amount_cents, tm.reason, tm.created_at, u.name
		FROM till_movements tm JOIN users u ON u.id = tm.created_by
		WHERE tm.till_session_id = ?1 ORDER BY tm.created_at, tm.rowid`, session.ID)
	if err != nil {
		return session, err
	}
	defer rows.Close()
	session.Movements = make([]tillMovementResponse, 0)
	for rows.Next() {
		var movement tillMovementResponse
		if err := rows.Scan(&movement.ID, &movement.Type, &movement.AmountCents, &movement.Reason, &movement.CreatedAt, &movement.CreatedBy); err != nil {
			return session, err
		}
		session.Movements = append(session.Movements, movement)
	}
	return session, rows.Err()
}
