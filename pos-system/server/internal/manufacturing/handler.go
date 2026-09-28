package manufacturing

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Run struct {
	ID        string     `json:"id"`
	Name      string     `json:"name"`
	Batch     string     `json:"batch"`
	Status    string     `json:"status"`
	OutputQty int        `json:"output_qty"`
	StartAt   time.Time  `json:"start_at"`
	EndAt     *time.Time `json:"end_at,omitempty"`
	CreatedAt time.Time  `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, name, batch, status, output_qty, start_at, end_at, created_at
		FROM manufacturing_runs ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Run{}
	for rows.Next() {
		var item Run
		if err := rows.Scan(&item.ID, &item.Name, &item.Batch, &item.Status, &item.OutputQty, &item.StartAt, &item.EndAt, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Name      string `json:"name" binding:"required"`
		Batch     string `json:"batch"`
		Status    string `json:"status"`
		OutputQty int    `json:"output_qty"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "planned"
	}
	var item Run
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO manufacturing_runs (name, batch, status, output_qty)
		VALUES (?1, ?2, ?3, ?4)
		RETURNING id, name, batch, status, output_qty, start_at, end_at, created_at`,
		req.Name, req.Batch, req.Status, req.OutputQty,
	).Scan(&item.ID, &item.Name, &item.Batch, &item.Status, &item.OutputQty, &item.StartAt, &item.EndAt, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
