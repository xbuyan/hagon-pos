package budgeting

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Budget struct {
	ID             string    `json:"id"`
	Name           string    `json:"name"`
	Category       string    `json:"category"`
	AllocatedCents int64     `json:"allocated_cents"`
	SpentCents     int64     `json:"spent_cents"`
	VarianceCents  int64     `json:"variance_cents"`
	Period         string    `json:"period"`
	CreatedAt      time.Time `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, name, category, allocated_cents, spent_cents, variance_cents, period, created_at
		FROM budgets ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Budget{}
	for rows.Next() {
		var item Budget
		if err := rows.Scan(&item.ID, &item.Name, &item.Category, &item.AllocatedCents, &item.SpentCents, &item.VarianceCents, &item.Period, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Name           string `json:"name" binding:"required"`
		Category       string `json:"category"`
		AllocatedCents int64  `json:"allocated_cents" binding:"required"`
		Period         string `json:"period"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	var item Budget
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO budgets (name, category, allocated_cents, spent_cents, variance_cents, period)
		VALUES (?1, ?2, ?3, 0, ?3, ?4)
		RETURNING id, name, category, allocated_cents, spent_cents, variance_cents, period, created_at`,
		req.Name, req.Category, req.AllocatedCents, req.Period,
	).Scan(&item.ID, &item.Name, &item.Category, &item.AllocatedCents, &item.SpentCents, &item.VarianceCents, &item.Period, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
