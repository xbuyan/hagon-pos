package auth

import (
	"context"
	"net/http"

	"github.com/gin-gonic/gin"
	"pos-server/internal/platform/database"

	"pos-server/internal/models"
)

type AuthHandler struct {
	DB *db.DB
}

type loginRequest struct {
	Email    string `json:"email" binding:"required,email"`
	Password string `json:"password" binding:"required"`
}

func (h *AuthHandler) Login(c *gin.Context) {
	var req loginRequest

	// Parse request body
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	var user models.User
	var storeID, storeName string

	// Current schema:
	// users(id, name, email, password_hash, role, active, ...)
	err := h.DB.QueryRow(
		context.Background(),
		`
		SELECT
			u.id,
			u.name,
			u.email,
			u.password_hash,
			COALESCE(r.name, u.role),
			u.active,
			COALESCE(u.store_id, ''),
			COALESCE(s.name, '')
		FROM users u
		LEFT JOIN roles r ON r.id = u.role_id
		LEFT JOIN stores s ON s.id = u.store_id
		WHERE u.email = ?1
		`,
		req.Email,
	).Scan(
		&user.ID,
		&user.Name,
		&user.Email,
		&user.PasswordHash,
		&user.RoleName,
		&user.Active,
		&storeID,
		&storeName,
	)

	if err != nil {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "invalid credentials",
		})
		return
	}

	// Check whether the account is active.
	if !user.Active {
		c.JSON(http.StatusForbidden, gin.H{
			"error": "account is inactive",
		})
		return
	}

	// Check password.
	if !CheckPassword(user.PasswordHash, req.Password) {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "invalid credentials",
		})
		return
	}

	// Generate JWT.
	token, err := GenerateToken(
		user.ID,
		user.RoleName,
		[]string{},
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "could not generate token",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"token": token,
		"user": gin.H{
			"id":         user.ID,
			"name":       user.Name,
			"email":      user.Email,
			"role":       user.RoleName,
			"active":     user.Active,
			"store_id":   storeID,
			"store_name": storeName,
		},
	})
}

func (h *AuthHandler) Me(c *gin.Context) {
	userID, exists := c.Get("user_id")

	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{
			"error": "unauthorized",
		})
		return
	}

	var user models.User
	var storeID, storeName string

	err := h.DB.QueryRow(
		context.Background(),
		`
		SELECT
			u.id,
			u.name,
			u.email,
			COALESCE(r.name, u.role),
			u.active,
			COALESCE(u.store_id, ''),
			COALESCE(s.name, '')
		FROM users u
		LEFT JOIN roles r ON r.id = u.role_id
		LEFT JOIN stores s ON s.id = u.store_id
		WHERE u.id = ?1
		`,
		userID,
	).Scan(
		&user.ID,
		&user.Name,
		&user.Email,
		&user.RoleName,
		&user.Active,
		&storeID,
		&storeName,
	)

	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "user not found",
		})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"id":         user.ID,
		"name":       user.Name,
		"email":      user.Email,
		"role":       user.RoleName,
		"active":     user.Active,
		"store_id":   storeID,
		"store_name": storeName,
	})
}
