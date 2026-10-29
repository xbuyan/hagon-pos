package main

import (
	"context"
	"log"
	"os"
	"strings"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"pos-server/internal/platform/cache"
	"pos-server/internal/platform/config"
	database "pos-server/internal/platform/database"
	"pos-server/internal/procurement"
	"pos-server/internal/routes"
)

func main() {
	config.LoadEnvFile()
	log.Printf("Gemini assistant configured: %t", strings.TrimSpace(os.Getenv("GEMINI_API_KEY")) != "")

	pool, err := database.Connect()
	if err != nil {
		log.Fatalf("failed to connect to database: %v", err)
	}
	defer pool.Close()

	if err := database.RunMigrations(pool); err != nil {
		log.Fatalf("failed to run migrations: %v", err)
	}

	// Initialize Redis / in-memory cache
	cache.InitCache()

	// Launch scheduled low-stock checks that submit requisitions for approval.
	reqHandler := &procurement.RequisitionHandler{DB: pool}
	go func() {
		// Wait a bit on startup
		time.Sleep(10 * time.Second)
		for {
			log.Println("running background low-stock auto-requisition scan...")

			// Find an admin user to attribute automated requisitions to.
			var adminUserID string
			err := pool.QueryRow(context.Background(), `
				SELECT u.id FROM users u 
				JOIN roles r ON u.role_id = r.id 
				WHERE r.name = 'admin' LIMIT 1`).Scan(&adminUserID)

			if err == nil && adminUserID != "" {
				err = reqHandler.AutoSubmitLowStock(context.Background(), adminUserID)
				if err != nil {
					log.Printf("error in background low-stock requisition submission: %v", err)
				} else {
					log.Println("background low-stock scan complete.")
				}
			} else {
				log.Println("warning: no admin user found for auto-requisition mapping")
			}

			// Repeat every 1 hour
			time.Sleep(1 * time.Hour)
		}
	}()

	router := gin.Default()

	allowedOrigins := config.FrontendOrigins()

	router.Use(cors.New(cors.Config{
		AllowOriginFunc: func(origin string) bool {
			_, allowed := allowedOrigins[origin]
			return allowed
		},
		AllowMethods:     []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowHeaders:     []string{"Origin", "Content-Type", "Authorization"},
		AllowCredentials: true,
	}))

	routes.Register(router, pool)

	port := config.Port()

	log.Printf("pos-server listening on :%s", port)
	if err := router.Run(":" + port); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
