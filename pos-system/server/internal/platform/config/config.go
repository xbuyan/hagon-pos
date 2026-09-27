package config

import (
	"log"
	"os"
	"strings"

	"github.com/joho/godotenv"
)

const defaultPort = "8080"

const defaultFrontendOrigins = "http://localhost:1420,http://127.0.0.1:1420,http://localhost:3000,tauri://localhost,http://tauri.localhost"

func LoadEnvFile() {
	if err := godotenv.Load(".env"); err != nil {
		log.Println("no .env file found, relying on system environment variables")
	}
}

func Port() string {
	if port := strings.TrimSpace(os.Getenv("PORT")); port != "" {
		return port
	}
	return defaultPort
}

func FrontendOrigins() map[string]struct{} {
	origins := strings.TrimSpace(os.Getenv("FRONTEND_ORIGINS"))
	if origins == "" {
		origins = defaultFrontendOrigins
	}
	allowed := make(map[string]struct{})
	for _, origin := range strings.Split(origins, ",") {
		if trimmed := strings.TrimSpace(origin); trimmed != "" {
			allowed[trimmed] = struct{}{}
		}
	}
	return allowed
}
