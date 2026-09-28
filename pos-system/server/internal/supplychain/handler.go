package supplychain

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Order struct {
	ID         string    `json:"id"`
	Reference  string    `json:"reference"`
	Supplier   string    `json:"supplier"`
	Status     string    `json:"status"`
	ExpectedAt string    `json:"expected_at"`
	Notes      string    `json:"notes"`
	CreatedAt  time.Time `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `SELECT id, reference, supplier, status, COALESCE(expected_at, ''), notes, created_at FROM supply_chain_orders ORDER BY created_at DESC LIMIT 200`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Order{}
	for rows.Next() {
		var item Order
		if err := rows.Scan(&item.ID, &item.Reference, &item.Supplier, &item.Status, &item.ExpectedAt, &item.Notes, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Reference  string `json:"reference" binding:"required"`
		Supplier   string `json:"supplier" binding:"required"`
		Status     string `json:"status"`
		ExpectedAt string `json:"expected_at"`
		Notes      string `json:"notes"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "planned"
	}
	var item Order
	err := h.DB.QueryRow(context.Background(), `INSERT INTO supply_chain_orders (reference, supplier, status, expected_at, notes) VALUES (?1, ?2, ?3, NULLIF(?4, ''), ?5) RETURNING id, reference, supplier, status, COALESCE(expected_at, ''), notes, created_at`, req.Reference, req.Supplier, req.Status, req.ExpectedAt, req.Notes).Scan(&item.ID, &item.Reference, &item.Supplier, &item.Status, &item.ExpectedAt, &item.Notes, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
