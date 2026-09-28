package hr

import (
	"context"
	"database/sql"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Employee struct {
	ID             string    `json:"id"`
	EmployeeNumber string    `json:"employee_number"`
	Name           string    `json:"name"`
	Email          string    `json:"email"`
	Phone          string    `json:"phone"`
	Role           string    `json:"role"`
	Department     string    `json:"department"`
	EmploymentType string    `json:"employment_type"`
	HireDate       string    `json:"hire_date"`
	Status         string    `json:"status"`
	CreatedAt      time.Time `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, employee_number, name, email, phone, role, department, employment_type, COALESCE(hire_date, ''), status, created_at
		FROM hr_employees ORDER BY created_at DESC LIMIT 100`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Employee{}
	for rows.Next() {
		var item Employee
		if err := rows.Scan(&item.ID, &item.EmployeeNumber, &item.Name, &item.Email, &item.Phone, &item.Role, &item.Department, &item.EmploymentType, &item.HireDate, &item.Status, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		EmployeeNumber string `json:"employee_number"`
		Name           string `json:"name" binding:"required"`
		Email          string `json:"email"`
		Phone          string `json:"phone"`
		Role           string `json:"role" binding:"required"`
		Department     string `json:"department"`
		EmploymentType string `json:"employment_type"`
		HireDate       string `json:"hire_date"`
		Status         string `json:"status"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "active"
	}
	if req.EmploymentType == "" {
		req.EmploymentType = "full_time"
	}
	var item Employee
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO hr_employees (employee_number, name, email, phone, role, department, employment_type, hire_date, status)
		VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULLIF(?8, ''), ?9)
		RETURNING id, employee_number, name, email, phone, role, department, employment_type, COALESCE(hire_date, ''), status, created_at`,
		req.EmployeeNumber, req.Name, req.Email, req.Phone, req.Role, req.Department, req.EmploymentType, req.HireDate, req.Status,
	).Scan(&item.ID, &item.EmployeeNumber, &item.Name, &item.Email, &item.Phone, &item.Role, &item.Department, &item.EmploymentType, &item.HireDate, &item.Status, &item.CreatedAt)
	if err != nil {
		if db.IsUniqueViolation(err) {
			c.JSON(http.StatusConflict, gin.H{"error": "employee number already exists"})
			return
		}
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}

func (h *Handler) UpdateStatus(c *gin.Context) {
	var req struct {
		Status string `json:"status" binding:"required,oneof=active on_leave suspended"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	var item Employee
	err := h.DB.QueryRow(context.Background(), `
		UPDATE hr_employees SET status = ?2
		WHERE id = ?1
		RETURNING id, employee_number, name, email, phone, role, department, employment_type, COALESCE(hire_date, ''), status, created_at`,
		c.Param("id"), req.Status,
	).Scan(&item.ID, &item.EmployeeNumber, &item.Name, &item.Email, &item.Phone, &item.Role, &item.Department, &item.EmploymentType, &item.HireDate, &item.Status, &item.CreatedAt)
	if err != nil {
		if err == sql.ErrNoRows {
			c.JSON(http.StatusNotFound, gin.H{"error": "employee not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, item)
}
