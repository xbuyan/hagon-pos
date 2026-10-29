package routes

import (
	"net/http"

	"pos-server/internal/accounting"
	"pos-server/internal/ai"
	"pos-server/internal/assets"
	"pos-server/internal/attendance"
	"pos-server/internal/auth"
	"pos-server/internal/branches"
	"pos-server/internal/budgeting"
	"pos-server/internal/crm"
	"pos-server/internal/customers"
	"pos-server/internal/expenses"
	"pos-server/internal/finance"
	"pos-server/internal/hr"
	"pos-server/internal/integrations/mpesa"
	"pos-server/internal/inventory"
	"pos-server/internal/loyalty"
	"pos-server/internal/maintenance"
	"pos-server/internal/manufacturing"
	"pos-server/internal/notifications"
	"pos-server/internal/organizations"
	"pos-server/internal/payroll"
	db "pos-server/internal/platform/database"
	"pos-server/internal/platform/middleware"
	"pos-server/internal/pos"
	"pos-server/internal/procurement"
	"pos-server/internal/products"
	"pos-server/internal/projects"
	"pos-server/internal/quality"
	"pos-server/internal/reports"
	"pos-server/internal/sales"
	"pos-server/internal/supplychain"
	"pos-server/internal/users"
	"pos-server/internal/warehouses"

	"github.com/gin-gonic/gin"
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
	accountingHandler := &accounting.Handler{DB: db}
	assetHandler := &assets.Handler{DB: db}
	attendanceHandler := &attendance.Handler{DB: db}
	branchHandler := &branches.Handler{DB: db}
	budgetHandler := &budgeting.Handler{DB: db}
	crmHandler := &crm.Handler{DB: db}
	expenseHandler := &expenses.Handler{DB: db}
	financeHandler := &finance.Handler{DB: db}
	hrHandler := &hr.Handler{DB: db}
	inventoryHandler := &inventory.Handler{DB: db}
	loyaltyHandler := &loyalty.Handler{DB: db}
	manufacturingHandler := &manufacturing.Handler{DB: db}
	maintenanceHandler := &maintenance.Handler{DB: db}
	notificationHandler := &notifications.Handler{DB: db}
	organizationHandler := &organizations.Handler{DB: db}
	payrollHandler := &payroll.Handler{DB: db}
	projectHandler := &projects.Handler{DB: db}
	qualityHandler := &quality.Handler{DB: db}
	supplyChainHandler := &supplychain.Handler{DB: db}
	warehouseHandler := &warehouses.Handler{DB: db}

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

		notificationGroup := api.Group("/notifications")
		notificationGroup.GET("", notificationHandler.List)
		notificationGroup.GET("/unread-count", notificationHandler.UnreadCount)
		notificationGroup.PATCH("/:id/read", notificationHandler.MarkRead)
		notificationGroup.POST("/read-all", notificationHandler.MarkAllRead)

		// Cash register and till sessions
		tillGroup := api.Group("/tills")
		tillGroup.Use(middleware.RequireRole("admin", "manager", "cashier"))
		tillGroup.GET("/active", cashRegisterHandler.Active)
		tillGroup.POST("", cashRegisterHandler.Open)
		tillGroup.POST("/:id/movements", cashRegisterHandler.Movement)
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
				middleware.RequireRole("admin", "manager", "procurement"),
				requisitionHandler.List,
			)

			reqGroup.GET(
				"/:id",
				middleware.RequireRole("admin", "manager", "procurement"),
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
				middleware.RequireRole("admin", "manager", "procurement"),
				lpoHandler.Create,
			)

			lpoGroup.GET(
				"",
				middleware.RequireRole("admin", "manager", "procurement"),
				lpoHandler.List,
			)

			lpoGroup.GET(
				"/:id",
				middleware.RequireRole("admin", "manager", "procurement"),
				lpoHandler.Get,
			)

			lpoGroup.GET(
				"/:id/pdf",
				middleware.RequireRole("admin", "manager", "procurement"),
				lpoHandler.PDF,
			)

			lpoGroup.POST(
				"/:id/send",
				middleware.RequireRole("admin", "manager", "procurement"),
				lpoHandler.Send,
			)

			lpoGroup.POST(
				"/:id/receive",
				middleware.RequireRole("admin", "manager", "storekeeper", "procurement"),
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
				middleware.RequireRole("admin", "manager", "procurement"),
				lpoHandler.CreateSupplier,
			)

			supGroup.GET(
				"/performance",
				middleware.RequireRole("admin", "manager", "procurement"),
				lpoHandler.SupplierPerformance,
			)
		}

		// Maintenance management
		maintenanceGroup := api.Group("/maintenance")
		maintenanceGroup.Use(middleware.RequireRole("admin", "manager", "procurement"))
		{
			maintenanceGroup.POST("/equipment", maintenanceHandler.CreateEquipment)
			maintenanceGroup.GET("/equipment", maintenanceHandler.ListEquipment)
			maintenanceGroup.GET("/equipment/:id", maintenanceHandler.GetEquipment)
			maintenanceGroup.POST("/requests", maintenanceHandler.CreateRequest)
			maintenanceGroup.GET("/requests", maintenanceHandler.ListRequests)
			maintenanceGroup.POST("/work-orders", maintenanceHandler.CreateWorkOrder)
			maintenanceGroup.GET("/work-orders", maintenanceHandler.ListWorkOrders)
			maintenanceGroup.GET("/alerts", maintenanceHandler.ListAlerts)
			maintenanceGroup.GET("/analytics", maintenanceHandler.Analytics)
			maintenanceGroup.GET("/spare-parts", maintenanceHandler.ListSpareParts)
			maintenanceGroup.POST("/spare-parts", maintenanceHandler.CreateSparePart)
			maintenanceGroup.GET("/history", maintenanceHandler.ListHistory)
			maintenanceGroup.PATCH("/equipment/:id/status", maintenanceHandler.UpdateEquipmentStatus)
			maintenanceGroup.PATCH("/work-orders/:id", maintenanceHandler.UpdateWorkOrder)
		}

		// Operational business modules for empty server folders
		accountingGroup := api.Group("/accounting")
		accountingGroup.Use(middleware.RequireRole("admin", "manager", "accountant"))
		{
			accountingGroup.GET("", accountingHandler.List)
			accountingGroup.POST("", accountingHandler.Create)
		}
		assetsGroup := api.Group("/assets")
		assetsGroup.Use(middleware.RequireRole("admin", "manager"))
		{
			assetsGroup.GET("", assetHandler.List)
			assetsGroup.POST("", assetHandler.Create)
		}
		attendanceGroup := api.Group("/attendance")
		attendanceGroup.Use(middleware.RequireRole("admin", "manager"))
		{
			attendanceGroup.GET("", attendanceHandler.List)
			attendanceGroup.POST("", attendanceHandler.Create)
		}
		branchesGroup := api.Group("/branches")
		branchesGroup.Use(middleware.RequireRole("admin", "manager"))
		{
			branchesGroup.GET("", branchHandler.List)
			branchesGroup.POST("", branchHandler.Create)
		}
		budgetsGroup := api.Group("/budgets")
		budgetsGroup.Use(middleware.RequireRole("admin", "manager", "accountant"))
		{
			budgetsGroup.GET("", budgetHandler.List)
			budgetsGroup.POST("", budgetHandler.Create)
		}
		crmGroup := api.Group("/crm")
		crmGroup.Use(middleware.RequireRole("admin", "manager"))
		{
			crmGroup.GET("", crmHandler.List)
			crmGroup.POST("", crmHandler.Create)
		}
		expensesGroup := api.Group("/expenses")
		expensesGroup.Use(middleware.RequireRole("admin", "manager", "accountant"))
		{
			expensesGroup.GET("", expenseHandler.List)
			expensesGroup.POST("", expenseHandler.Create)
		}
		financeGroup := api.Group("/finance")
		financeGroup.Use(middleware.RequireRole("admin", "manager", "accountant"))
		{
			financeGroup.GET("", financeHandler.List)
			financeGroup.POST("", financeHandler.Create)
		}
		hrGroup := api.Group("/hr")
		hrGroup.Use(middleware.RequireRole("admin", "manager"))
		{
			hrGroup.GET("", hrHandler.List)
			hrGroup.POST("", hrHandler.Create)
			hrGroup.PATCH("/:id/status", hrHandler.UpdateStatus)
		}
		inventoryGroup := api.Group("/inventory")
		inventoryGroup.Use(middleware.RequireRole("admin", "manager", "storekeeper"))
		{
			inventoryGroup.GET("", inventoryHandler.List)
			inventoryGroup.POST("", inventoryHandler.Create)
		}
		loyaltyGroup := api.Group("/loyalty")
		loyaltyGroup.Use(middleware.RequireRole("admin", "manager"))
		{
			loyaltyGroup.GET("", loyaltyHandler.List)
			loyaltyGroup.POST("", loyaltyHandler.Create)
		}
		manufacturingGroup := api.Group("/manufacturing")
		manufacturingGroup.Use(middleware.RequireRole("admin", "manager"))
		{
			manufacturingGroup.GET("", manufacturingHandler.List)
			manufacturingGroup.POST("", manufacturingHandler.Create)
		}
		organizationsGroup := api.Group("/organizations")
		organizationsGroup.Use(middleware.RequireRole("admin", "manager"))
		{
			organizationsGroup.GET("", organizationHandler.List)
			organizationsGroup.POST("", organizationHandler.Create)
		}
		payrollGroup := api.Group("/payroll")
		payrollGroup.Use(middleware.RequireRole("admin", "manager"))
		{
			payrollGroup.GET("", payrollHandler.List)
			payrollGroup.POST("", payrollHandler.Create)
			payrollGroup.PATCH("/:id/status", payrollHandler.UpdateStatus)
		}
		projectsGroup := api.Group("/projects")
		projectsGroup.Use(middleware.RequireRole("admin", "manager"))
		projectsGroup.GET("", projectHandler.List)
		projectsGroup.POST("", projectHandler.Create)
		qualityGroup := api.Group("/quality")
		qualityGroup.GET("", middleware.RequireRole("admin", "manager", "storekeeper", "accountant", "procurement", "quality_control_officer"), qualityHandler.List)
		qualityGroup.GET("/pending", middleware.RequireRole("admin", "manager", "storekeeper", "accountant", "procurement", "quality_control_officer"), qualityHandler.Pending)
		qualityGroup.POST("", middleware.RequireRole("admin", "quality_control_officer"), qualityHandler.Create)
		supplyChainGroup := api.Group("/supply-chain")
		supplyChainGroup.Use(middleware.RequireRole("admin", "manager", "procurement"))
		supplyChainGroup.GET("", supplyChainHandler.List)
		supplyChainGroup.POST("", supplyChainHandler.Create)
		warehousesGroup := api.Group("/warehouses")
		warehousesGroup.Use(middleware.RequireRole("admin", "manager", "storekeeper"))
		warehousesGroup.GET("", warehouseHandler.List)
		warehousesGroup.POST("", warehouseHandler.Create)

		// Reports
		repGroup := api.Group("/reports")

		{
			repGroup.GET(
				"/stock-valuation",
				middleware.RequireRole("admin", "manager", "accountant"),
				reportHandler.StockValuation,
			)

			repGroup.GET(
				"/stock-movements",
				middleware.RequireRole("admin", "manager", "storekeeper", "accountant"),
				reportHandler.StockMovements,
			)

			repGroup.GET(
				"/stock-turnover",
				middleware.RequireRole("admin", "manager", "accountant"),
				reportHandler.StockTurnover,
			)

			repGroup.GET(
				"/slow-moving",
				middleware.RequireRole("admin", "manager", "accountant"),
				reportHandler.SlowMovingStock,
			)

			repGroup.GET(
				"/abc-analysis",
				middleware.RequireRole("admin", "manager", "accountant"),
				reportHandler.ABCAnalysis,
			)

			repGroup.GET(
				"/reorder-suggestions",
				middleware.RequireRole("admin", "manager", "accountant"),
				reportHandler.ReorderSuggestions,
			)

			repGroup.GET(
				"/sales-analysis",
				middleware.RequireRole("admin", "manager", "accountant"),
				reportHandler.SalesAnalysis,
			)
		}
	}
}
