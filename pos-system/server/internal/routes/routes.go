package routes

import (
	"net/http"

	"github.com/gin-gonic/gin"
	"pos-server/internal/db"

	"pos-server/internal/handlers"
	"pos-server/internal/middleware"
)

func Register(r *gin.Engine, db *db.DB) {
	auth := &handlers.AuthHandler{DB: db}
	products := &handlers.ProductHandler{DB: db}
	categories := &handlers.CategoryHandler{DB: db}
	sales := &handlers.SaleHandler{DB: db}
	users := &handlers.UserHandler{DB: db}
	requisitions := &handlers.RequisitionHandler{DB: db}
	lpo := &handlers.LPOHandler{DB: db}
	grns := &handlers.GRNHandler{DB: db}
	reports := &handlers.ReportHandler{DB: db}
	mpesa := &handlers.MpesaHandler{DB: db}
	customers := &handlers.CustomerHandler{DB: db}
	assistant := &handlers.AssistantHandler{DB: db}
	cashRegister := &handlers.CashRegisterHandler{DB: db}

	// Health
	health := func(c *gin.Context) {
		c.JSON(http.StatusOK, gin.H{
			"status": "ok",
		})
	}
	r.GET("/health", health)
	r.GET("/api/health", health)

	// Authentication
	r.POST("/api/auth/login", auth.Login)
	r.POST("/api/mpesa/callback", mpesa.STKCallback)

	// Protected API
	api := r.Group("/api")
	api.Use(middleware.RequireAuth())

	{
		// Current user
		api.GET("/me", auth.Me)
		api.POST("/assistant/chat", assistant.Chat)

		// Cash register and till sessions
		tillGroup := api.Group("/tills")
		tillGroup.Use(middleware.RequireRole("admin", "manager", "cashier"))
		tillGroup.GET("/active", cashRegister.Active)
		tillGroup.POST("", cashRegister.Open)
		tillGroup.POST("/:terminal/movements", cashRegister.Movement)
		tillGroup.POST("/:id/close", cashRegister.Close)

		// Products
		api.GET(
			"/products",
			middleware.RequireRole("admin", "manager", "cashier", "storekeeper", "procurement"),
			products.List,
		)

		api.POST(
			"/products",
			middleware.RequireRole("admin"),
			products.Create,
		)

		api.PUT(
			"/products/:id",
			middleware.RequireRole("admin"),
			products.Update,
		)

		api.DELETE(
			"/products/:id",
			middleware.RequireRole("admin"),
			products.Deactivate,
		)

		api.PATCH(
			"/products/:id/stock",
			middleware.RequireRole("admin", "manager", "storekeeper"),
			products.AdjustStock,
		)

		// Categories
		api.GET(
			"/categories",
			middleware.RequireRole("admin", "manager", "cashier", "storekeeper"),
			categories.List,
		)

		api.POST(
			"/categories",
			middleware.RequireRole("admin"),
			categories.Create,
		)

		// Sales
		salesGroup := api.Group("/sales")

		{
			salesGroup.POST(
				"",
				middleware.RequireRole("admin", "manager", "cashier"),
				sales.Create,
			)

			salesGroup.GET(
				"",
				middleware.RequireRole("admin", "manager", "cashier"),
				sales.List,
			)

			salesGroup.GET(
				"/:id",
				middleware.RequireRole("admin", "manager", "cashier"),
				sales.Get,
			)

			salesGroup.GET(
				"/:id/pdf",
				middleware.RequireRole("admin", "manager", "cashier"),
				sales.PDF,
			)

			salesGroup.POST(
				"/:id/void",
				middleware.RequireRole("admin", "manager"),
				sales.Void,
			)

			salesGroup.POST(
				"/:id/return",
				middleware.RequireRole("admin", "manager"),
				sales.ReturnSale,
			)
		}

		// M-Pesa STK Push
		mpesaGroup := api.Group("/mpesa")
		mpesaGroup.Use(middleware.RequireRole("admin", "manager", "cashier"))
		mpesaGroup.POST("/stk", mpesa.StartSTKPush)
		mpesaGroup.GET("/stk/:id", mpesa.STKStatus)

		// Customers
		customerGroup := api.Group("/customers")
		customerGroup.Use(middleware.RequireRole("admin", "manager", "cashier"))
		customerGroup.GET("", customers.List)
		customerGroup.POST("", customers.Create)

		// Users
		adminGroup := api.Group("")
		adminGroup.Use(middleware.RequireRole("admin"))

		{
			adminGroup.GET(
				"/users",
				users.List,
			)

			adminGroup.POST(
				"/users",
				users.Create,
			)

			adminGroup.PATCH(
				"/users/:id/active",
				users.SetActive,
			)

			adminGroup.GET(
				"/users/roles",
				users.ListRoles,
			)

			adminGroup.GET(
				"/users/stores",
				users.ListStores,
			)

			adminGroup.POST(
				"/users/stores",
				users.CreateStore,
			)
		}

		// Requisitions
		reqGroup := api.Group("/requisitions")

		{
			reqGroup.POST(
				"",
				middleware.RequireRole("admin", "manager"),
				requisitions.Create,
			)

			reqGroup.GET(
				"",
				middleware.RequireRole("admin", "manager"),
				requisitions.List,
			)

			reqGroup.GET(
				"/:id",
				middleware.RequireRole("admin", "manager"),
				requisitions.Get,
			)

			reqGroup.PUT(
				"/:id",
				middleware.RequireRole("admin", "manager"),
				requisitions.Update,
			)

			reqGroup.POST(
				"/:id/:action",
				middleware.RequireRole("admin", "manager"),
				requisitions.TransitionWorkflow,
			)
		}

		// LPO
		lpoGroup := api.Group("/lpos")

		{
			lpoGroup.POST(
				"",
				middleware.RequireRole("admin"),
				lpo.Create,
			)

			lpoGroup.GET(
				"",
				middleware.RequireRole("admin", "manager"),
				lpo.List,
			)

			lpoGroup.GET(
				"/:id",
				middleware.RequireRole("admin", "manager"),
				lpo.Get,
			)

			lpoGroup.GET(
				"/:id/pdf",
				middleware.RequireRole("admin", "manager"),
				lpo.PDF,
			)

			lpoGroup.POST(
				"/:id/send",
				middleware.RequireRole("admin"),
				lpo.Send,
			)

			lpoGroup.POST(
				"/:id/receive",
				middleware.RequireRole("admin", "manager"),
				lpo.ReceiveGoods,
			)

			lpoGroup.POST(
				"/:id/cancel",
				middleware.RequireRole("admin"),
				lpo.Cancel,
			)
		}

		// Direct goods receiving
		grnGroup := api.Group("/grns")
		grnGroup.Use(middleware.RequireRole("admin", "manager", "storekeeper", "procurement"))
		grnGroup.GET("", grns.List)
		grnGroup.POST("", grns.Create)

		// Suppliers
		supGroup := api.Group("/suppliers")

		{
			supGroup.GET(
				"",
				middleware.RequireRole("admin", "manager", "storekeeper", "procurement"),
				lpo.ListSuppliers,
			)

			supGroup.POST(
				"",
				middleware.RequireRole("admin"),
				lpo.CreateSupplier,
			)

			supGroup.GET(
				"/performance",
				middleware.RequireRole("admin", "manager"),
				lpo.SupplierPerformance,
			)
		}

		// Reports
		repGroup := api.Group("/reports")

		{
			repGroup.GET(
				"/stock-valuation",
				middleware.RequireRole("admin", "manager"),
				reports.StockValuation,
			)

			repGroup.GET(
				"/stock-turnover",
				middleware.RequireRole("admin", "manager"),
				reports.StockTurnover,
			)

			repGroup.GET(
				"/slow-moving",
				middleware.RequireRole("admin", "manager"),
				reports.SlowMovingStock,
			)

			repGroup.GET(
				"/abc-analysis",
				middleware.RequireRole("admin", "manager"),
				reports.ABCAnalysis,
			)

			repGroup.GET(
				"/reorder-suggestions",
				middleware.RequireRole("admin", "manager"),
				reports.ReorderSuggestions,
			)

			repGroup.GET(
				"/sales-analysis",
				middleware.RequireRole("admin", "manager"),
				reports.SalesAnalysis,
			)
		}
	}
}
