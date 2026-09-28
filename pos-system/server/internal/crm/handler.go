package crm

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Lead struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	Company    string    `json:"company"`
	Phone      string    `json:"phone"`
	Email      string    `json:"email"`
	Stage      string    `json:"stage"`
	ValueCents int64     `json:"value_cents"`
	CreatedAt  time.Time `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, name, company, phone, email, stage, value_cents, created_at
		FROM crm_leads ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Lead{}
	for rows.Next() {
		var item Lead
		if err := rows.Scan(&item.ID, &item.Name, &item.Company, &item.Phone, &item.Email, &item.Stage, &item.ValueCents, &item.CreatedAt); err != nil {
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
		Company    string `json:"company"`
		Phone      string `json:"phone"`
		Email      string `json:"email"`
		Stage      string `json:"stage"`
		ValueCents int64  `json:"value_cents"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Stage == "" {
		req.Stage = "new"
	}
	var item Lead
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO crm_leads (name, company, phone, email, stage, value_cents)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6)
		RETURNING id, name, company, phone, email, stage, value_cents, created_at`,
		req.Name, req.Company, req.Phone, req.Email, req.Stage, req.ValueCents,
	).Scan(&item.ID, &item.Name, &item.Company, &item.Phone, &item.Email, &item.Stage, &item.ValueCents, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
