package accounting

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Entry struct {
	ID          string    `json:"id"`
	Reference   string    `json:"reference"`
	EntryType   string    `json:"entry_type"`
	AmountCents int64     `json:"amount_cents"`
	Description string    `json:"description"`
	Status      string    `json:"status"`
	CreatedAt   time.Time `json:"created_at"`
}

type createEntryRequest struct {
	Reference   string `json:"reference" binding:"required"`
	EntryType   string `json:"entry_type" binding:"required"`
	AmountCents int64  `json:"amount_cents" binding:"required,gt=0"`
	Description string `json:"description" binding:"required"`
	Status      string `json:"status"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, reference, entry_type, amount_cents, description, status, created_at
		FROM accounting_entries ORDER BY created_at DESC LIMIT 100`, nil...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Entry{}
	for rows.Next() {
		var item Entry
		if err := rows.Scan(&item.ID, &item.Reference, &item.EntryType, &item.AmountCents, &item.Description, &item.Status, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req createEntryRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "posted"
	}
	var item Entry
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO accounting_entries (reference, entry_type, amount_cents, description, status)
		VALUES (?1, ?2, ?3, ?4, ?5)
		RETURNING id, reference, entry_type, amount_cents, description, status, created_at`,
		req.Reference, req.EntryType, req.AmountCents, req.Description, req.Status,
	).Scan(&item.ID, &item.Reference, &item.EntryType, &item.AmountCents, &item.Description, &item.Status, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
