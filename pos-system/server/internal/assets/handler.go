package assets

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Asset struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	Category   string    `json:"category"`
	Location   string    `json:"location"`
	Status     string    `json:"status"`
	Condition  string    `json:"condition"`
	Remarks    string    `json:"remarks"`
	ValueCents int64     `json:"value_cents"`
	AssignedTo string    `json:"assigned_to,omitempty"`
	AcquiredAt time.Time `json:"acquired_at"`
	CreatedAt  time.Time `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, name, category, location, status, condition, remarks, value_cents, assigned_to, acquired_at, created_at
		FROM assets ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Asset{}
	for rows.Next() {
		var item Asset
		if err := rows.Scan(&item.ID, &item.Name, &item.Category, &item.Location, &item.Status, &item.Condition, &item.Remarks, &item.ValueCents, &item.AssignedTo, &item.AcquiredAt, &item.CreatedAt); err != nil {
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
		Category   string `json:"category"`
		Location   string `json:"location"`
		Status     string `json:"status"`
		Condition  string `json:"condition"`
		Remarks    string `json:"remarks"`
		ValueCents int64  `json:"value_cents"`
		AssignedTo string `json:"assigned_to"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Category == "" {
		req.Category = "Equipment"
	}
	if req.Status == "" {
		req.Status = "active"
	}
	if req.Condition == "" {
		req.Condition = "good"
	}
	var item Asset
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO assets (name, category, location, status, condition, remarks, value_cents, assigned_to)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
		RETURNING id, name, category, location, status, condition, remarks, value_cents, assigned_to, acquired_at, created_at`,
		req.Name, req.Category, req.Location, req.Status, req.Condition, req.Remarks, req.ValueCents, req.AssignedTo,
	).Scan(&item.ID, &item.Name, &item.Category, &item.Location, &item.Status, &item.Condition, &item.Remarks, &item.ValueCents, &item.AssignedTo, &item.AcquiredAt, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
