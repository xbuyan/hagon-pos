package customers

import (
	"errors"
	"net/http"
	"strings"

	"database/sql"
	"github.com/gin-gonic/gin"
	"pos-server/internal/platform/database"
)

type CustomerHandler struct {
	DB *db.DB
}

type customerRecord struct {
	ID               string `json:"id"`
	Name             string `json:"name"`
	Phone            string `json:"phone"`
	Email            string `json:"email,omitempty"`
	LoyaltyPoints    int    `json:"loyalty_points"`
	CreditLimitCents int64  `json:"credit_limit_cents"`
	BalanceCents     int64  `json:"balance_cents"`
	VIPLevel         string `json:"vip_level"`
}

func (h *CustomerHandler) List(c *gin.Context) {
	userID, exists := c.Get("user_id")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "user not authenticated"})
		return
	}
	role, _ := c.Get("role")

	rows, err := h.DB.Query(c.Request.Context(), `
		SELECT c.id, c.name, c.phone, COALESCE(c.email, ''),
			c.loyalty_points, c.credit_limit_cents, c.balance_cents, c.vip_level
		FROM customers c
		JOIN users u ON u.id = ?1
		WHERE (?2 = 'admin' OR c.store_id = u.store_id)
		  AND c.active = TRUE
		ORDER BY c.name
	`, userID, role)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not load customers"})
		return
	}
	defer rows.Close()

	customers := make([]customerRecord, 0)
	for rows.Next() {
		var customer customerRecord
		if err := rows.Scan(
			&customer.ID,
			&customer.Name,
			&customer.Phone,
			&customer.Email,
			&customer.LoyaltyPoints,
			&customer.CreditLimitCents,
			&customer.BalanceCents,
			&customer.VIPLevel,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "could not read customer records"})
			return
		}
		customers = append(customers, customer)
	}
	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not read customer records"})
		return
	}
	c.JSON(http.StatusOK, customers)
}

func (h *CustomerHandler) Create(c *gin.Context) {
	userID, exists := c.Get("user_id")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "user not authenticated"})
		return
	}
	var req struct {
		Name             string `json:"name" binding:"required"`
		Phone            string `json:"phone" binding:"required"`
		Email            string `json:"email"`
		CreditLimitCents int64  `json:"credit_limit_cents" binding:"gte=0"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if role, _ := c.Get("role"); role == "cashier" && req.CreditLimitCents > 0 {
		c.JSON(http.StatusForbidden, gin.H{"error": "only a manager or admin can assign a customer credit limit"})
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Phone = strings.TrimSpace(req.Phone)
	req.Email = strings.TrimSpace(req.Email)
	if req.Name == "" || req.Phone == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "customer name and phone are required"})
		return
	}

	ctx := c.Request.Context()
	var customer customerRecord
	err := h.DB.QueryRow(ctx, `
		INSERT INTO customers (store_id, created_by, name, phone, email, credit_limit_cents)
		SELECT u.store_id, u.id, ?2, ?3, NULLIF(?4, ''), ?5
		FROM users u
		WHERE u.id = ?1 AND u.store_id IS NOT NULL
		RETURNING id, name, phone, COALESCE(email, ''), loyalty_points,
			credit_limit_cents, balance_cents, vip_level
	`, userID, req.Name, req.Phone, req.Email, req.CreditLimitCents).Scan(
		&customer.ID,
		&customer.Name,
		&customer.Phone,
		&customer.Email,
		&customer.LoyaltyPoints,
		&customer.CreditLimitCents,
		&customer.BalanceCents,
		&customer.VIPLevel,
	)
	if err != nil {
		if db.IsUniqueViolation(err) {
			c.JSON(http.StatusConflict, gin.H{"error": "a customer with this phone number already exists in the store"})
			return
		}
		if errors.Is(err, sql.ErrNoRows) {
			c.JSON(http.StatusBadRequest, gin.H{"error": "user is not assigned to a store"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not create customer"})
		return
	}

	c.JSON(http.StatusCreated, customer)
}
