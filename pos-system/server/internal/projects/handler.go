package projects

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Project struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Owner       string    `json:"owner"`
	Status      string    `json:"status"`
	BudgetCents int64     `json:"budget_cents"`
	StartDate   string    `json:"start_date"`
	DueDate     string    `json:"due_date"`
	CreatedAt   time.Time `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `SELECT id, name, owner, status, budget_cents, COALESCE(start_date, ''), COALESCE(due_date, ''), created_at FROM projects ORDER BY created_at DESC LIMIT 200`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Project{}
	for rows.Next() {
		var item Project
		if err := rows.Scan(&item.ID, &item.Name, &item.Owner, &item.Status, &item.BudgetCents, &item.StartDate, &item.DueDate, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Name        string `json:"name" binding:"required"`
		Owner       string `json:"owner"`
		Status      string `json:"status"`
		BudgetCents int64  `json:"budget_cents" binding:"gte=0"`
		StartDate   string `json:"start_date"`
		DueDate     string `json:"due_date"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "planned"
	}
	var item Project
	err := h.DB.QueryRow(context.Background(), `INSERT INTO projects (name, owner, status, budget_cents, start_date, due_date) VALUES (?1, ?2, ?3, ?4, NULLIF(?5, ''), NULLIF(?6, '')) RETURNING id, name, owner, status, budget_cents, COALESCE(start_date, ''), COALESCE(due_date, ''), created_at`, req.Name, req.Owner, req.Status, req.BudgetCents, req.StartDate, req.DueDate).Scan(&item.ID, &item.Name, &item.Owner, &item.Status, &item.BudgetCents, &item.StartDate, &item.DueDate, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
