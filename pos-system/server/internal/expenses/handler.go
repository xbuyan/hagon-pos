package expenses

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Expense struct {
	ID          string    `json:"id"`
	Category    string    `json:"category"`
	Vendor      string    `json:"vendor"`
	AmountCents int64     `json:"amount_cents"`
	Status      string    `json:"status"`
	Notes       string    `json:"notes"`
	CreatedAt   time.Time `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, category, vendor, amount_cents, status, notes, created_at
		FROM expenses ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Expense{}
	for rows.Next() {
		var item Expense
		if err := rows.Scan(&item.ID, &item.Category, &item.Vendor, &item.AmountCents, &item.Status, &item.Notes, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Category    string `json:"category" binding:"required"`
		Vendor      string `json:"vendor" binding:"required"`
		AmountCents int64  `json:"amount_cents" binding:"required,gt=0"`
		Status      string `json:"status"`
		Notes       string `json:"notes"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "pending"
	}
	var item Expense
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO expenses (category, vendor, amount_cents, status, notes)
		VALUES (?1, ?2, ?3, ?4, ?5)
		RETURNING id, category, vendor, amount_cents, status, notes, created_at`,
		req.Category, req.Vendor, req.AmountCents, req.Status, req.Notes,
	).Scan(&item.ID, &item.Category, &item.Vendor, &item.AmountCents, &item.Status, &item.Notes, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
