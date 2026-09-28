package attendance

import (
	"context"
	"net/http"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct{ DB *db.DB }

type Record struct {
	ID        string     `json:"id"`
	Employee  string     `json:"employee"`
	Date      string     `json:"date"`
	CheckIn   time.Time  `json:"check_in"`
	CheckOut  *time.Time `json:"check_out,omitempty"`
	Status    string     `json:"status"`
	CreatedAt time.Time  `json:"created_at"`
}

func (h *Handler) List(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, employee, work_date, check_in, check_out, status, created_at
		FROM attendance_records ORDER BY work_date DESC LIMIT 100`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	items := []Record{}
	for rows.Next() {
		var item Record
		if err := rows.Scan(&item.ID, &item.Employee, &item.Date, &item.CheckIn, &item.CheckOut, &item.Status, &item.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		items = append(items, item)
	}
	c.JSON(http.StatusOK, items)
}

func (h *Handler) Create(c *gin.Context) {
	var req struct {
		Employee string `json:"employee" binding:"required"`
		Date     string `json:"date" binding:"required"`
		Status   string `json:"status"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.Status == "" {
		req.Status = "present"
	}
	var item Record
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO attendance_records (employee, work_date, status)
		VALUES (?1, ?2, ?3)
		RETURNING id, employee, work_date, check_in, check_out, status, created_at`,
		req.Employee, req.Date, req.Status,
	).Scan(&item.ID, &item.Employee, &item.Date, &item.CheckIn, &item.CheckOut, &item.Status, &item.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, item)
}
