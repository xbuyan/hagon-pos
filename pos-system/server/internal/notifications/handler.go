package notifications

import (
	"database/sql"
	"net/http"
	"strconv"

	"github.com/gin-gonic/gin"
	database "pos-server/internal/platform/database"
)

type Handler struct {
	DB *database.DB
}

func (h *Handler) List(c *gin.Context) {
	userID, ok := c.Get("user_id")
	userIDStr, ok := userID.(string)
	if !ok || userIDStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	limit := 50
	if raw := c.Query("limit"); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 1 || parsed > 100 {
			c.JSON(http.StatusBadRequest, gin.H{"error": "limit must be between 1 and 100"})
			return
		}
		limit = parsed
	}

	query := `
		SELECT id, category, title, message, COALESCE(link, ''), created_at, read_at
		FROM notifications
		WHERE recipient_id = ?1`
	if c.Query("unread_only") == "true" {
		query += ` AND read_at IS NULL`
	}
	query += ` ORDER BY created_at DESC, id DESC LIMIT ?2`
	rows, err := h.DB.Query(c.Request.Context(), query, userIDStr, limit)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to load notifications"})
		return
	}
	defer rows.Close()

	items := make([]Notification, 0)
	for rows.Next() {
		var item Notification
		var readAt sql.NullTime
		if err := rows.Scan(
			&item.ID, &item.Category, &item.Title, &item.Message, &item.Link, &item.CreatedAt, &readAt,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to read notifications"})
			return
		}
		if readAt.Valid {
			item.ReadAt = &readAt.Time
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to read notifications"})
		return
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) UnreadCount(c *gin.Context) {
	userID, ok := c.Get("user_id")
	userIDStr, ok := userID.(string)
	if !ok || userIDStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	var count int
	if err := h.DB.QueryRow(c.Request.Context(), `
		SELECT COUNT(*) FROM notifications WHERE recipient_id = ?1 AND read_at IS NULL`,
		userIDStr,
	).Scan(&count); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to count unread notifications"})
		return
	}
	c.JSON(http.StatusOK, gin.H{"unread_count": count})
}

func (h *Handler) MarkRead(c *gin.Context) {
	userID, ok := c.Get("user_id")
	userIDStr, ok := userID.(string)
	if !ok || userIDStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	result, err := h.DB.Exec(c.Request.Context(), `
		UPDATE notifications SET read_at = CURRENT_TIMESTAMP
		WHERE id = ?1 AND recipient_id = ?2`,
		c.Param("id"), userIDStr)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to update notification"})
		return
	}
	if result.RowsAffected() == 0 {
		c.JSON(http.StatusNotFound, gin.H{"error": "notification not found"})
		return
	}
	c.Status(http.StatusNoContent)
	c.Writer.WriteHeaderNow()
}

func (h *Handler) MarkAllRead(c *gin.Context) {
	userID, ok := c.Get("user_id")
	userIDStr, ok := userID.(string)
	if !ok || userIDStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "authentication required"})
		return
	}
	if _, err := h.DB.Exec(c.Request.Context(), `
		UPDATE notifications SET read_at = CURRENT_TIMESTAMP
		WHERE recipient_id = ?1 AND read_at IS NULL`,
		userIDStr,
	); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": "failed to mark notifications as read"})
		return
	}
	c.Status(http.StatusNoContent)
	c.Writer.WriteHeaderNow()
}
