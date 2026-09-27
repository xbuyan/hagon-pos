package routes

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"pos-server/internal/ai"
	"pos-server/internal/auth"
	"pos-server/internal/customers"
	"pos-server/internal/integrations/mpesa"
	"pos-server/internal/platform/database"
	"pos-server/internal/platform/middleware"
	"pos-server/internal/pos"
	"pos-server/internal/procurement"
	"pos-server/internal/products"
	"pos-server/internal/reports"
	"pos-server/internal/sales"
	"pos-server/internal/users"
)

func Register(r *gin.Engine, db *db.DB) {
	authHandler := &auth.AuthHandler{DB: db}
	productHandler := &products.ProductHandler{DB: db}
	categoryHandler := &products.CategoryHandler{DB: db}
	saleHandler := &sales.SaleHandler{DB: db}
	userHandler := &users.UserHandler{DB: db}
	requisitionHandler := &procurement.RequisitionHandler{DB: db}
	lpoHandler := &procurement.LPOHandler{DB: db}
	grnHandler := &procurement.GRNHandler{DB: db}
	reportHandler := &reports.ReportHandler{DB: db}
	mpesaHandler := &mpesa.MpesaHandler{DB: db}
	customerHandler := &customers.CustomerHandler{DB: db}
	assistantHandler := &ai.AssistantHandler{DB: db}
	cashRegisterHandler := &pos.CashRegisterHandler{DB: db}

	// Health
	health := func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status": "ok",
		})
	}
	r.GET("/health", health)
	r.GET("/api/health", health)

	// Authentication
	r.POST("/api/auth/login", authHandler.Login)
	r.POST("/api/mpesa/callback", mpesaHandler.STKCallback)

	// Protected API
	api := r.Group("/api")
	api.Use(middleware.RequireAuth())

	{
		// Current user
		api.GET("/me", authHandler.Me)
		api.POST("/assistant/chat", assistantHandler.Chat)

		// Cash register and till sessions
		tillGroup := api.Group("/tills")
		tillGroup.Use(middleware.RequireRole("admin", "manager", "cashier"))
		tillGroup.GET("/active", cashRegisterHandler.Active)
		tillGroup.POST("", cashRegisterHandler.Open)
		tillGroup.POST("/:terminal/movements", cashRegisterHandler.Movement)
		tillGroup.POST("/:id/close", cashRegisterHandler.Close)

		// Products
		api.GET(
			"/products",
			middleware.RequireRole("admin", "manager", "cashier", "storekeeper", "procurement"),
			productHandler.List,
		)

		api.POST(
			"/products",
			middleware.RequireRole("admin"),
			productHandler.Create,
		)

		api.PUT(
			"/products/:id",
			middleware.RequireRole("admin"),
			productHandler.Update,
		)

		api.DELETE(
			"/products/:id",
			middleware.RequireRole("admin"),
			productHandler.Deactivate,
		)

		api.PATCH(
			"/products/:id/stock",
			middleware.RequireRole("admin", "manager", "storekeeper"),
			productHandler.AdjustStock,
		)

		// Categories
		api.GET(
			"/categories",
			middleware.RequireRole("admin", "manager", "cashier", "storekeeper"),
			categoryHandler.List,
		)

		api.POST(
			"/categories",
			middleware.RequireRole("admin"),
			categoryHandler.Create,
		)

		// Sales
		salesGroup := api.Group("/sales")

		{
			salesGroup.POST(
				"",
				middleware.RequireRole("admin", "manager", "cashier"),
				saleHandler.Create,
			)

			salesGroup.GET(
				"",
				middleware.RequireRole("admin", "manager", "cashier"),
				saleHandler.List,
			)

			salesGroup.GET(
				"/:id",
				middleware.RequireRole("admin", "manager", "cashier"),
				saleHandler.Get,
			)

			salesGroup.GET(
				"/:id/pdf",
				middleware.RequireRole("admin", "manager", "cashier"),
				saleHandler.PDF,
			)

			salesGroup.POST(
				"/:id/void",
				middleware.RequireRole("admin", "manager"),
				saleHandler.Void,
			)

			salesGroup.POST(
				"/:id/return",
				middleware.RequireRole("admin", "manager"),
				saleHandler.ReturnSale,
			)
		}

		// M-Pesa STK Push
		mpesaGroup := api.Group("/mpesa")
		mpesaGroup.Use(middleware.RequireRole("admin", "manager", "cashier"))
		mpesaGroup.POST("/stk", mpesaHandler.StartSTKPush)
		mpesaGroup.GET("/stk/:id", mpesaHandler.STKStatus)

		// Customers
		customerGroup := api.Group("/customers")
		customerGroup.Use(middleware.RequireRole("admin", "manager", "cashier"))
		customerGroup.GET("", customerHandler.List)
		customerGroup.POST("", customerHandler.Create)

		// Users
		adminGroup := api.Group("")
		adminGroup.Use(middleware.RequireRole("admin"))

		{
			adminGroup.GET(
				"/users",
				userHandler.List,
			)

			adminGroup.POST(
				"/users",
				userHandler.Create,
			)

			adminGroup.PATCH(
				"/users/:id/active",
				userHandler.SetActive,
			)

			adminGroup.GET(
				"/users/roles",
				userHandler.ListRoles,
			)

			adminGroup.GET(
				"/users/stores",
				userHandler.ListStores,
			)

			adminGroup.POST(
				"/users/stores",
				userHandler.CreateStore,
			)
		}

		// Requisitions
		reqGroup := api.Group("/requisitions")

		{
			reqGroup.POST(
				"",
				middleware.RequireRole("admin", "manager"),
				requisitionHandler.Create,
			)

			reqGroup.GET(
				"",
				middleware.RequireRole("admin", "manager"),
				requisitionHandler.List,
			)

			reqGroup.GET(
				"/:id",
				middleware.RequireRole("admin", "manager"),
				requisitionHandler.Get,
			)

			reqGroup.PUT(
				"/:id",
				middleware.RequireRole("admin", "manager"),
				requisitionHandler.Update,
			)

			reqGroup.POST(
				"/:id/:action",
				middleware.RequireRole("admin", "manager"),
				requisitionHandler.TransitionWorkflow,
			)
		}

		// LPO
		lpoGroup := api.Group("/lpos")

		{
			lpoGroup.POST(
				"",
				middleware.RequireRole("admin"),
				lpoHandler.Create,
			)

			lpoGroup.GET(
				"",
				middleware.RequireRole("admin", "manager"),
				lpoHandler.List,
			)

			lpoGroup.GET(
				"/:id",
				middleware.RequireRole("admin", "manager"),
				lpoHandler.Get,
			)

			lpoGroup.GET(
				"/:id/pdf",
				middleware.RequireRole("admin", "manager"),
				lpoHandler.PDF,
			)

			lpoGroup.POST(
				"/:id/send",
				middleware.RequireRole("admin"),
				lpoHandler.Send,
			)

			lpoGroup.POST(
				"/:id/receive",
				middleware.RequireRole("admin", "manager"),
				lpoHandler.ReceiveGoods,
			)

			lpoGroup.POST(
				"/:id/cancel",
				middleware.RequireRole("admin"),
				lpoHandler.Cancel,
			)
		}

		// Direct goods receiving
		grnGroup := api.Group("/grns")
		grnGroup.Use(middleware.RequireRole("admin", "manager", "storekeeper", "procurement"))
		grnGroup.GET("", grnHandler.List)
		grnGroup.POST("", grnHandler.Create)

		// Suppliers
		supGroup := api.Group("/suppliers")

		{
			supGroup.GET(
				"",
				middleware.RequireRole("admin", "manager", "storekeeper", "procurement"),
				lpoHandler.ListSuppliers,
			)

			supGroup.POST(
				"",
				middleware.RequireRole("admin"),
				lpoHandler.CreateSupplier,
			)

			supGroup.GET(
				"/performance",
				middleware.RequireRole("admin", "manager"),
				lpoHandler.SupplierPerformance,
			)
		}

		// Reports
		repGroup := api.Group("/reports")

		{
			repGroup.GET(
				"/stock-valuation",
				middleware.RequireRole("admin", "manager"),
				reportHandler.StockValuation,
			)

			repGroup.GET(
				"/stock-turnover",
				middleware.RequireRole("admin", "manager"),
				reportHandler.StockTurnover,
			)

			repGroup.GET(
				"/slow-moving",
				middleware.RequireRole("admin", "manager"),
				reportHandler.SlowMovingStock,
			)

			repGroup.GET(
				"/abc-analysis",
				middleware.RequireRole("admin", "manager"),
				reportHandler.ABCAnalysis,
			)

			repGroup.GET(
				"/reorder-suggestions",
				middleware.RequireRole("admin", "manager"),
				reportHandler.ReorderSuggestions,
			)

			repGroup.GET(
				"/sales-analysis",
				middleware.RequireRole("admin", "manager"),
				reportHandler.SalesAnalysis,
			)
		}
	}
}
