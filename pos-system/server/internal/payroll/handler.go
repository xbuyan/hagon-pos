package payroll

import (
	"context"
	"database/sql"
	"net/http"
	"strings"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Run struct {
	ID               string     `json:"id"`
	Period           string     `json:"period"`
	Employee         string     `json:"employee"`
	GrossCents       int64      `json:"gross_cents"`
	AllowancesCents  int64      `json:"allowances_cents"`
	DeductionsCents  int64      `json:"deductions_cents"`
	NetCents         int64      `json:"net_cents"`
	Status           string     `json:"status"`
	PaymentReference string     `json:"payment_reference,omitempty"`
	PaidAt           *time.Time `json:"paid_at,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, period, employee, gross_cents, allowances_cents, deductions_cents, net_cents, status, COALESCE(payment_reference, ''), paid_at, created_at
		FROM payroll_runs ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Run{}
	for rows.Next() {
		var item Run
		if err := rows.Scan(&item.ID, &item.Period, &item.Employee, &item.GrossCents, &item.AllowancesCents, &item.DeductionsCents, &item.NetCents, &item.Status, &item.PaymentReference, &item.PaidAt, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Period          string `json:"period" binding:"required"`
		Employee        string `json:"employee" binding:"required"`
		GrossCents      int64  `json:"gross_cents" binding:"required,gt=0"`
		AllowancesCents int64  `json:"allowances_cents" binding:"gte=0"`
		DeductionsCents int64  `json:"deductions_cents" binding:"gte=0"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	netCents := req.GrossCents + req.AllowancesCents - req.DeductionsCents
	if netCents < 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "deductions cannot exceed gross pay and allowances"})
		return
	}
	var item Run
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO payroll_runs (period, employee, gross_cents, allowances_cents, deductions_cents, net_cents, status)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6, 'draft')
		RETURNING id, period, employee, gross_cents, allowances_cents, deductions_cents, net_cents, status, COALESCE(payment_reference, ''), paid_at, created_at`,
		req.Period, req.Employee, req.GrossCents, req.AllowancesCents, req.DeductionsCents, netCents,
	).Scan(&item.ID, &item.Period, &item.Employee, &item.GrossCents, &item.AllowancesCents, &item.DeductionsCents, &item.NetCents, &item.Status, &item.PaymentReference, &item.PaidAt, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}

func (h *Handler) UpdateStatus(c *gin.Context) {
	var req struct {
		Status           string `json:"status" binding:"required,oneof=approved paid"`
		PaymentReference string `json:"payment_reference"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	var currentStatus string
	if err := h.DB.QueryRow(context.Background(), `SELECT status FROM payroll_runs WHERE id = ?1`, c.Param("id")).Scan(&currentStatus); err != nil {
		if err == sql.ErrNoRows {
			c.JSON(http.StatusNotFound, gin.H{"error": "payroll run not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if (req.Status == "approved" && currentStatus != "draft") || (req.Status == "paid" && currentStatus != "approved") {
		c.JSON(http.StatusConflict, gin.H{"error": "payroll status transition is not allowed"})
		return
	}
	if req.Status == "paid" && strings.TrimSpace(req.PaymentReference) == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "payment reference is required to mark a payroll run paid"})
		return
	}
	var item Run
	err := h.DB.QueryRow(context.Background(), `
		UPDATE payroll_runs SET status = ?2, payment_reference = CASE WHEN ?2 = 'paid' THEN ?3 ELSE payment_reference END,
			paid_at = CASE WHEN ?2 = 'paid' THEN CURRENT_TIMESTAMP ELSE paid_at END
		WHERE id = ?1
		RETURNING id, period, employee, gross_cents, allowances_cents, deductions_cents, net_cents, status, COALESCE(payment_reference, ''), paid_at, created_at`,
		c.Param("id"), req.Status, strings.TrimSpace(req.PaymentReference),
	).Scan(&item.ID, &item.Period, &item.Employee, &item.GrossCents, &item.AllowancesCents, &item.DeductionsCents, &item.NetCents, &item.Status, &item.PaymentReference, &item.PaidAt, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, item)
}
