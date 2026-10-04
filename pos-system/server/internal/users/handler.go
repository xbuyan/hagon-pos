package users

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"pos-server/internal/platform/database"

	"pos-server/internal/audit"
	"pos-server/internal/auth"
	"pos-server/internal/models"
)

type UserHandler struct {
	DB *db.DB
}

// LIST USERS

func (h *UserHandler) List(c *gin.Context) {
	ctx := c.Request.Context()

	rows, err := h.DB.Query(ctx, `
		SELECT
			u.id,
			u.name,
			u.email,
			u.role_id,
			r.name AS role_name,
			u.store_id,
			st.name AS store_name,
			u.status,
			u.created_at
		FROM users u
		LEFT JOIN roles r ON u.role_id = r.id
		LEFT JOIN stores st ON u.store_id = st.id
		ORDER BY u.created_at DESC
	`)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	defer rows.Close()

	users := []models.User{}

	for rows.Next() {
		var u models.User

		if err := rows.Scan(
			&u.ID,
			&u.Name,
			&u.Email,
			&u.RoleID,
			&u.RoleName,
			&u.StoreID,
			&u.StoreName,
			&u.Status,
			&u.CreatedAt,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		u.Active = u.Status == "active"

		users = append(users, u)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, users)
}

// CREATE USER

type createUserRequest struct {
	Name     string `json:"name" binding:"required"`
	Email    string `json:"email" binding:"required,email"`
	Password string `json:"password" binding:"required,min=8"`
	RoleID   string `json:"role_id" binding:"required"`
	StoreID  string `json:"store_id" binding:"required"`
}

func (h *UserHandler) Create(c *gin.Context) {
	var req createUserRequest

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	ctx := c.Request.Context()

	// Verify role exists

	var roleName string

	err := h.DB.QueryRow(
		ctx,
		`
		SELECT name
		FROM roles
		WHERE id = ?1
		`,
		req.RoleID,
	).Scan(&roleName)

	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "selected role does not exist",
		})
		return
	}

	// Verify store exists

	var storeID string

	err = h.DB.QueryRow(
		ctx,
		`
		SELECT id
		FROM stores
		WHERE id = ?1
		`,
		req.StoreID,
	).Scan(&storeID)

	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": "selected store does not exist",
		})
		return
	}

	// Hash password

	hash, err := auth.HashPassword(req.Password)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": "could not process password",
		})
		return
	}

	// Create user

	var id string
	storedRoleName := roleName
	if roleName == "quality_control_officer" {
		storedRoleName = "storekeeper"
	}

	err = h.DB.QueryRow(
		ctx,
		`
		INSERT INTO users (
			name,
			email,
			password_hash,
			role_id,
			store_id,
			status,
			role,
			active
		)
		VALUES (
			?1,
			?2,
			?3,
			?4,
			?5,
			'active',
			?6,
			true
		)
		RETURNING id
		`,
		req.Name,
		req.Email,
		hash,
		req.RoleID,
		req.StoreID,
		storedRoleName,
	).Scan(&id)

	if err != nil {
		c.JSON(http.StatusConflict, gin.H{
			"error": "could not create user",
		})
		return
	}

	// Audit

	adminID, exists := c.Get("user_id")

	if exists {
		adminIDStr, ok := adminID.(string)

		if ok {
			audit.LogAudit(
				ctx,
				h.DB,
				adminIDStr,
				"create_user",
				"user",
				id,
				map[string]interface{}{
					"name":  req.Name,
					"email": req.Email,
					"role":  roleName,
				},
			)
		}
	}

	c.JSON(http.StatusCreated, gin.H{
		"id":       id,
		"name":     req.Name,
		"email":    req.Email,
		"role":     roleName,
		"role_id":  req.RoleID,
		"store_id": req.StoreID,
		"status":   "active",
	})
}

// ACTIVATE / DEACTIVATE USER

func (h *UserHandler) SetActive(c *gin.Context) {
	id := c.Param("id")

	var req struct {
		Active bool `json:"active"`
	}

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	status := "suspended"

	if req.Active {
		status = "active"
	}

	ctx := c.Request.Context()

	result, err := h.DB.Exec(
		ctx,
		`
		UPDATE users
		SET
			status = ?1,
			active = ?2,
			updated_at = CURRENT_TIMESTAMP
		WHERE id = ?3
		`,
		status,
		req.Active,
		id,
	)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	if result.RowsAffected() == 0 {
		c.JSON(http.StatusNotFound, gin.H{
			"error": "user not found",
		})
		return
	}

	adminID, exists := c.Get("user_id")

	if exists {
		adminIDStr, ok := adminID.(string)

		if ok {
			audit.LogAudit(
				ctx,
				h.DB,
				adminIDStr,
				"set_active",
				"user",
				id,
				map[string]interface{}{
					"active": req.Active,
					"status": status,
				},
			)
		}
	}

	c.JSON(http.StatusOK, gin.H{
		"status": "updated",
		"active": req.Active,
	})
}

// LIST ROLES

func (h *UserHandler) ListRoles(c *gin.Context) {
	ctx := c.Request.Context()

	rows, err := h.DB.Query(
		ctx,
		`
		SELECT
			id,
			name,
			description
		FROM roles
		ORDER BY name
		`,
	)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	defer rows.Close()

	roles := []models.Role{}

	for rows.Next() {
		var role models.Role

		if err := rows.Scan(
			&role.ID,
			&role.Name,
			&role.Description,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		roles = append(roles, role)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, roles)
}

// LIST STORES

func (h *UserHandler) ListStores(c *gin.Context) {
	ctx := c.Request.Context()

	rows, err := h.DB.Query(
		ctx,
		`
		SELECT
			id,
			name,
			location,
			created_at
		FROM stores
		ORDER BY name
		`,
	)

	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	defer rows.Close()

	stores := []models.Store{}

	for rows.Next() {
		var store models.Store

		if err := rows.Scan(
			&store.ID,
			&store.Name,
			&store.Location,
			&store.CreatedAt,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{
				"error": err.Error(),
			})
			return
		}

		stores = append(stores, store)
	}

	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{
			"error": err.Error(),
		})
		return
	}

	c.JSON(http.StatusOK, stores)
}

// CREATE STORE

func (h *UserHandler) CreateStore(c *gin.Context) {
	var req struct {
		Name     string `json:"name" binding:"required"`
		Location string `json:"location"`
	}

	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{
			"error": err.Error(),
		})
		return
	}

	ctx := c.Request.Context()

	var id string

	err := h.DB.QueryRow(
		ctx,
		`
		INSERT INTO stores (
			name,
			location
		)
		VALUES (?1, ?2)
		RETURNING id
		`,
		req.Name,
		req.Location,
	).Scan(&id)

	if err != nil {
		c.JSON(http.StatusConflict, gin.H{
			"error": "could not create store",
		})
		return
	}

	adminID, exists := c.Get("user_id")

	if exists {
		adminIDStr, ok := adminID.(string)

		if ok {
			audit.LogAudit(
				ctx,
				h.DB,
				adminIDStr,
				"create_store",
				"store",
				id,
				map[string]interface{}{
					"name": req.Name,
				},
			)
		}
	}

	c.JSON(http.StatusCreated, gin.H{
		"id":       id,
		"name":     req.Name,
		"location": req.Location,
	})
}
