package routes

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"github.com/jackc/pgx/v5/pgxpool"

	"pos-server/internal/handlers"
	"pos-server/internal/middleware"
	"pos-server/internal/models"
)

func Register(r *gin.Engine, db *pgxpool.Pool) {
	auth := &handlers.AuthHandler{DB: db}
	products := &handlers.ProductHandler{DB: db}
	categories := &handlers.CategoryHandler{DB: db}
	sales := &handlers.SaleHandler{DB: db}
	users := &handlers.UserHandler{DB: db}

	r.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{"status": "ok"})
	})

	// Public
	r.POST("/api/auth/login", auth.Login)

	api := r.Group("/api")
	api.Use(middleware.RequireAuth())
	{
		api.GET("/me", auth.Me)

		// Shared read access: both the manager point (POS terminal) and the
		// admin point (Next.js admin panel) need the catalog.
		api.GET("/products", products.List)
		api.GET("/categories", categories.List)

		// Manager point: checkout and same-shift stock lookups.
		manager := api.Group("")
		manager.Use(middleware.RequireRole(string(models.RoleManager), string(models.RoleAdmin)))
		{
			manager.POST("/sales", sales.Create)
			manager.GET("/sales", sales.List)
			manager.GET("/sales/:id", sales.Get)
			manager.PATCH("/products/:id/stock", products.AdjustStock)
		}

		// Admin point: catalog management, staff accounts, voids, reports.
		admin := api.Group("")
		admin.Use(middleware.RequireRole(string(models.RoleAdmin)))
		{
			admin.POST("/products", products.Create)
			admin.PUT("/products/:id", products.Update)
			admin.DELETE("/products/:id", products.Deactivate)
			admin.POST("/categories", categories.Create)

			admin.POST("/sales/:id/void", sales.Void)

			admin.GET("/users", users.List)
			admin.POST("/users", users.Create)
			admin.PATCH("/users/:id/active", users.SetActive)
		}
	}
}
