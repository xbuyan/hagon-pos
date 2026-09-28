package finance

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Summary struct {
	ID           string    `json:"id"`
	Name         string    `json:"name"`
	Period       string    `json:"period"`
	RevenueCents int64     `json:"revenue_cents"`
	ExpenseCents int64     `json:"expense_cents"`
	ProfitCents  int64     `json:"profit_cents"`
	CreatedAt    time.Time `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, name, period, revenue_cents, expense_cents, profit_cents, created_at
		FROM finance_periods ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Summary{}
	for rows.Next() {
		var item Summary
		if err := rows.Scan(&item.ID, &item.Name, &item.Period, &item.RevenueCents, &item.ExpenseCents, &item.ProfitCents, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Name         string `json:"name" binding:"required"`
		Period       string `json:"period" binding:"required"`
		RevenueCents int64  `json:"revenue_cents"`
		ExpenseCents int64  `json:"expense_cents"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	var item Summary
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO finance_periods (name, period, revenue_cents, expense_cents, profit_cents)
		VALUES (?1, ?2, ?3, ?4, (?3 - ?4))
		RETURNING id, name, period, revenue_cents, expense_cents, profit_cents, created_at`,
		req.Name, req.Period, req.RevenueCents, req.ExpenseCents,
	).Scan(&item.ID, &item.Name, &item.Period, &item.RevenueCents, &item.ExpenseCents, &item.ProfitCents, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
