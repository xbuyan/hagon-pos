package loyalty

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Program struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	Type       string    `json:"type"`
	PointsRate int       `json:"points_rate"`
	Status     string    `json:"status"`
	CreatedAt  time.Time `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, name, type, points_rate, status, created_at
		FROM loyalty_programs ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Program{}
	for rows.Next() {
		var item Program
		if err := rows.Scan(&item.ID, &item.Name, &item.Type, &item.PointsRate, &item.Status, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Name       string `json:"name" binding:"required"`
		Type       string `json:"type"`
		PointsRate int    `json:"points_rate"`
		Status     string `json:"status"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Type == "" {
		req.Type = "points"
	}
	if req.Status == "" {
		req.Status = "active"
	}
	var item Program
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO loyalty_programs (name, type, points_rate, status)
		VALUES (?1, ?2, ?3, ?4)
		RETURNING id, name, type, points_rate, status, created_at`,
		req.Name, req.Type, req.PointsRate, req.Status,
	).Scan(&item.ID, &item.Name, &item.Type, &item.PointsRate, &item.Status, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
