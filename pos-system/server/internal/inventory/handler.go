package inventory

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Item struct {
	ID           string    `json:"id"`
	Name         string    `json:"name"`
	SKU          string    `json:"sku"`
	Location     string    `json:"location"`
	QtyOnHand    int       `json:"qty_on_hand"`
	ReorderLevel int       `json:"reorder_level"`
	Status       string    `json:"status"`
	CreatedAt    time.Time `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, name, sku, location, qty_on_hand, reorder_level, status, created_at
		FROM inventory_items ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Item{}
	for rows.Next() {
		var item Item
		if err := rows.Scan(&item.ID, &item.Name, &item.SKU, &item.Location, &item.QtyOnHand, &item.ReorderLevel, &item.Status, &item.CreatedAt); err != nil {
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
		SKU          string `json:"sku" binding:"required"`
		Location     string `json:"location"`
		QtyOnHand    int    `json:"qty_on_hand"`
		ReorderLevel int    `json:"reorder_level"`
		Status       string `json:"status"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "active"
	}
	var item Item
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO inventory_items (name, sku, location, qty_on_hand, reorder_level, status)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6)
		RETURNING id, name, sku, location, qty_on_hand, reorder_level, status, created_at`,
		req.Name, req.SKU, req.Location, req.QtyOnHand, req.ReorderLevel, req.Status,
	).Scan(&item.ID, &item.Name, &item.SKU, &item.Location, &item.QtyOnHand, &item.ReorderLevel, &item.Status, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
