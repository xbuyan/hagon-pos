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
	ID                string    `json:"id"`
	Reference         string    `json:"reference"`
	ItemName          string    `json:"item_name"`
	ProductID         string    `json:"product_id,omitempty"`
	QuantityInspected int       `json:"quantity_inspected"`
	QuantityReleased  int       `json:"quantity_released"`
	Inspector         string    `json:"inspector"`
	Status            string    `json:"status"`
	Findings          string    `json:"findings"`
	InspectedAt       time.Time `json:"inspected_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `SELECT id, reference, item_name, COALESCE(product_id, ''), quantity_inspected, quantity_released, inspector, status, findings, inspected_at FROM quality_inspections ORDER BY inspected_at DESC LIMIT 200`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Inspection{}
	for rows.Next() {
		var item Inspection
		if err := rows.Scan(&item.ID, &item.Reference, &item.ItemName, &item.ProductID, &item.QuantityInspected, &item.QuantityReleased, &item.Inspector, &item.Status, &item.Findings, &item.InspectedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Reference         string `json:"reference" binding:"required"`
		ItemName          string `json:"item_name" binding:"required"`
		ProductID         string `json:"product_id"`
		QuantityInspected int    `json:"quantity_inspected" binding:"gte=0"`
		Inspector         string `json:"inspector"`
		Status            string `json:"status"`
		Findings          string `json:"findings"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "pending"
	}
	if req.Status == "passed" && (req.ProductID == "" || req.QuantityInspected <= 0) {
		c.JSON(http.StatusBadRequest, gin.H{"error": "passed inspections require a product and a positive inspected quantity"})
		return
	}
	if req.Status != "pending" && req.Status != "passed" && req.Status != "failed" && req.Status != "rework" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "inspection status must be pending, passed, failed, or rework"})
		return
	}
	userIDValue, exists := c.Get("user_id")
	userID, ok := userIDValue.(string)
	if !exists || !ok || userID == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authenticated inspector is required"})
		return
	}
	if err := h.DB.QueryRow(c.Request.Context(), `
		SELECT name FROM users WHERE id = ?1 AND active = 1`, userID).Scan(&req.Inspector); err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "active inspector account not found"})
		return
	}
	var item Inspection
	err := h.DB.QueryRow(c.Request.Context(), `INSERT INTO quality_inspections (reference, item_name, product_id, quantity_inspected, inspector, status, findings) VALUES (?1, ?2, NULLIF(?3, ''), ?4, ?5, ?6, ?7) RETURNING id, reference, item_name, COALESCE(product_id, ''), quantity_inspected, quantity_released, inspector, status, findings, inspected_at`, req.Reference, req.ItemName, req.ProductID, req.QuantityInspected, req.Inspector, req.Status, req.Findings).Scan(&item.ID, &item.Reference, &item.ItemName, &item.ProductID, &item.QuantityInspected, &item.QuantityReleased, &item.Inspector, &item.Status, &item.Findings, &item.InspectedAt)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
