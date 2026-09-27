package main

import (
	"context"
	"log"
	"os"
	"strings"
	"time"

	"github.com/gin-contrib/cors"
	"github.com/gin-gonic/gin"
	"github.com/joho/godotenv"

	"pos-server/internal/db"
	"pos-server/internal/handlers"
	"pos-server/internal/routes"
	"pos-server/internal/utils"
)

func main() {
	// Load .env if present (ignored in production where env vars are injected)
	if err := godotenv.Load(".env"); err != nil {
		log.Println("no .env file found, relying on system environment variables")
	}
	log.Printf("Gemini assistant configured: %t", strings.TrimSpace(os.Getenv("GEMINI_API_KEY")) != "")

	pool, err := db.Connect()
	if err != nil {
		log.Fatalf("failed to connect to database: %v", err)
	}
	defer pool.Close()

	if err := db.RunMigrations(pool); err != nil {
		log.Fatalf("failed to run migrations: %v", err)
	}

	// Initialize Redis / in-memory cache
	utils.InitCache()

	// Launch scheduled goroutine for low stock checks & auto requisition drafting
	reqHandler := &handlers.RequisitionHandler{DB: pool}
	go func() {
		// Wait a bit on startup
		time.Sleep(10 * time.Second)
		for {
			log.Println("running background low-stock auto-requisition scan...")

			// Find admin user ID to associate with auto-draft requisitions
			var adminUserID string
			err := pool.QueryRow(context.Background(), `
				SELECT u.id FROM users u 
				JOIN roles r ON u.role_id = r.id 
				WHERE r.name = 'admin' LIMIT 1`).Scan(&adminUserID)

			if err == nil && adminUserID != "" {
				err = reqHandler.AutoDraftLowStock(context.Background(), adminUserID)
				if err != nil {
					log.Printf("error in background auto-draft requisition: %v", err)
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

	allowedOrigins := make(map[string]struct{})
	origins := os.Getenv("FRONTEND_ORIGINS")
	if origins == "" {
		origins = "http://localhost:1420,http://127.0.0.1:1420,http://localhost:3000,tauri://localhost,http://tauri.localhost"
	}
	for _, origin := range strings.Split(origins, ",") {
		if trimmed := strings.TrimSpace(origin); trimmed != "" {
			allowedOrigins[trimmed] = struct{}{}
		}
	}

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

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}

	log.Printf("pos-server listening on :%s", port)
	if err := router.Run(":" + port); err != nil {
		log.Fatalf("server error: %v", err)
	}
}
