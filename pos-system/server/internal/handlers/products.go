package handlers

import (
	"context"
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"

	"pos-server/internal/models"
)

type ProductHandler struct {
	DB *pgxpool.Pool
}

// List is used by both the POS terminal (manager point, active items only by
// default) and the admin panel (all items, including inactive).
func (h *ProductHandler) List(c *gin.Context) {
	includeInactive := c.Query("all") == "true"

	query := `SELECT id, sku, name, category_id, price_cents, cost_cents, stock_qty, reorder_level, active
	          FROM products`
	if !includeInactive {
		query += ` WHERE active = TRUE`
	}
	query += ` ORDER BY name ASC`

	rows, err := h.DB.Query(context.Background(), query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	products := []models.Product{}
	for rows.Next() {
		var p models.Product
		if err := rows.Scan(&p.ID, &p.SKU, &p.Name, &p.CategoryID, &p.PriceCents, &p.CostCents, &p.StockQty, &p.ReorderLevel, &p.Active); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		products = append(products, p)
	}

	c.JSON(http.StatusOK, products)
}

type upsertProductRequest struct {
	SKU          string  `json:"sku" binding:"required"`
	Name         string  `json:"name" binding:"required"`
	CategoryID   *string `json:"category_id"`
	PriceCents   int64   `json:"price_cents" binding:"required,min=0"`
	CostCents    int64   `json:"cost_cents"`
	StockQty     int     `json:"stock_qty"`
	ReorderLevel int     `json:"reorder_level"`
}

// Create and Update are admin-only (wired that way in routes).
func (h *ProductHandler) Create(c *gin.Context) {
	var req upsertProductRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var id string
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO products (sku, name, category_id, price_cents, cost_cents, stock_qty, reorder_level)
		VALUES ($1, $2, $3, $4, $5, $6, $7)
		RETURNING id`,
		req.SKU, req.Name, req.CategoryID, req.PriceCents, req.CostCents, req.StockQty, req.ReorderLevel,
	).Scan(&id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusCreated, gin.H{"id": id})
}

func (h *ProductHandler) Update(c *gin.Context) {
	id := c.Param("id")

	var req upsertProductRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	tag, err := h.DB.Exec(context.Background(), `
		UPDATE products
		SET sku=$1, name=$2, category_id=$3, price_cents=$4, cost_cents=$5,
		    stock_qty=$6, reorder_level=$7, updated_at=now()
		WHERE id=$8`,
		req.SKU, req.Name, req.CategoryID, req.PriceCents, req.CostCents, req.StockQty, req.ReorderLevel, id,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "product not found"})
		return
	}

	c.JSON(http.StatusOK, gin.H{"status": "updated"})
}

// Deactivate is a soft delete (admin-only) so historic sales keep their product reference.
func (h *ProductHandler) Deactivate(c *gin.Context) {
	id := c.Param("id")
	_, err := h.DB.Exec(context.Background(), `UPDATE products SET active=FALSE, updated_at=now() WHERE id=$1`, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, gin.H{"status": "deactivated"})
}

// AdjustStock lets a manager or admin restock / correct inventory, logging a movement row.
func (h *ProductHandler) AdjustStock(c *gin.Context) {
	id := c.Param("id")
	userID, _ := c.Get("user_id")

	var req struct {
		ChangeQty int    `json:"change_qty" binding:"required"`
		Reason    string `json:"reason" binding:"required,oneof=restock adjustment"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	ctx := context.Background()
	tx, err := h.DB.Begin(ctx)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer tx.Rollback(ctx)

	tag, err := tx.Exec(ctx, `UPDATE products SET stock_qty = stock_qty + $1, updated_at=now() WHERE id=$2`, req.ChangeQty, id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if tag.RowsAffected() == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "product not found"})
		return
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO stock_movements (product_id, change_qty, reason, created_by)
		VALUES ($1, $2, $3, $4)`, id, req.ChangeQty, req.Reason, userID)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	if err := tx.Commit(ctx); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	c.JSON(http.StatusOK, gin.H{"status": "stock updated"})
}

type CategoryHandler struct {
	DB *pgxpool.Pool
}

func (h *CategoryHandler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `SELECT id, name FROM categories ORDER BY name`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	categories := []models.Category{}
	for rows.Next() {
		var cat models.Category
		if err := rows.Scan(&cat.ID, &cat.Name); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		categories = append(categories, cat)
	}
	c.JSON(http.StatusOK, categories)
}

func (h *CategoryHandler) Create(c *gin.Context) {
	var req struct {
		Name string `json:"name" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}

	var id string
	err := h.DB.QueryRow(context.Background(),
		`INSERT INTO categories (name) VALUES ($1) RETURNING id`, req.Name).Scan(&id)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, gin.H{"id": id})
}
