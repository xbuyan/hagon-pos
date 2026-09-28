package warehouses

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Warehouse struct {
	ID            string    `json:"id"`
	Name          string    `json:"name"`
	Location      string    `json:"location"`
	CapacityUnits int       `json:"capacity_units"`
	Status        string    `json:"status"`
	CreatedAt     time.Time `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `SELECT id, name, location, capacity_units, status, created_at FROM warehouses ORDER BY name LIMIT 200`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Warehouse{}
	for rows.Next() {
		var item Warehouse
		if err := rows.Scan(&item.ID, &item.Name, &item.Location, &item.CapacityUnits, &item.Status, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Name          string `json:"name" binding:"required"`
		Location      string `json:"location"`
		CapacityUnits int    `json:"capacity_units" binding:"gte=0"`
		Status        string `json:"status"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "active"
	}
	var item Warehouse
	err := h.DB.QueryRow(context.Background(), `INSERT INTO warehouses (name, location, capacity_units, status) VALUES (?1, ?2, ?3, ?4) RETURNING id, name, location, capacity_units, status, created_at`, req.Name, req.Location, req.CapacityUnits, req.Status).Scan(&item.ID, &item.Name, &item.Location, &item.CapacityUnits, &item.Status, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
