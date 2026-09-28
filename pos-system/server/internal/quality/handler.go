package quality

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Inspection struct {
	ID          string    `json:"id"`
	Reference   string    `json:"reference"`
	ItemName    string    `json:"item_name"`
	Inspector   string    `json:"inspector"`
	Status      string    `json:"status"`
	Findings    string    `json:"findings"`
	InspectedAt time.Time `json:"inspected_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `SELECT id, reference, item_name, inspector, status, findings, inspected_at FROM quality_inspections ORDER BY inspected_at DESC LIMIT 200`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Inspection{}
	for rows.Next() {
		var item Inspection
		if err := rows.Scan(&item.ID, &item.Reference, &item.ItemName, &item.Inspector, &item.Status, &item.Findings, &item.InspectedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Reference string `json:"reference" binding:"required"`
		ItemName  string `json:"item_name" binding:"required"`
		Inspector string `json:"inspector"`
		Status    string `json:"status"`
		Findings  string `json:"findings"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "pending"
	}
	var item Inspection
	err := h.DB.QueryRow(context.Background(), `INSERT INTO quality_inspections (reference, item_name, inspector, status, findings) VALUES (?1, ?2, ?3, ?4, ?5) RETURNING id, reference, item_name, inspector, status, findings, inspected_at`, req.Reference, req.ItemName, req.Inspector, req.Status, req.Findings).Scan(&item.ID, &item.Reference, &item.ItemName, &item.Inspector, &item.Status, &item.Findings, &item.InspectedAt)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
