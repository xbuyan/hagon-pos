package maintenance

import (
	"context"
	"database/sql"
	"net/http"
	"strings"
	"time"

	"pos-server/internal/notifications"
	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"
)

type Handler struct {
	DB *db.DB
}

type Equipment struct {
	ID              string     `json:"id"`
	Name            string     `json:"name"`
	Category        string     `json:"category"`
	AssetType       string     `json:"asset_type"`
	Model           string     `json:"model,omitempty"`
	SerialNumber    string     `json:"serial_number,omitempty"`
	Manufacturer    string     `json:"manufacturer,omitempty"`
	Location        string     `json:"location,omitempty"`
	AssignedTo      string     `json:"assigned_to,omitempty"`
	Status          string     `json:"status"`
	LastServiceAt   *time.Time `json:"last_service_at,omitempty"`
	NextServiceAt   *time.Time `json:"next_service_at,omitempty"`
	WarrantyUntil   *time.Time `json:"warranty_until,omitempty"`
	DowntimeHours   int        `json:"downtime_hours"`
	MaintenanceCost int64      `json:"maintenance_cost_cents"`
	Notes           string     `json:"notes,omitempty"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
}

type MaintenanceRequest struct {
	ID              string     `json:"id"`
	EquipmentID     string     `json:"equipment_id,omitempty"`
	EquipmentName   string     `json:"equipment_name,omitempty"`
	Title           string     `json:"title"`
	RequestType     string     `json:"request_type"`
	Priority        string     `json:"priority"`
	RequestedBy     string     `json:"requested_by"`
	RequestedByName string     `json:"requested_by_name,omitempty"`
	Description     string     `json:"description"`
	Status          string     `json:"status"`
	RequestedAt     time.Time  `json:"requested_at"`
	ResolvedAt      *time.Time `json:"resolved_at,omitempty"`
}

type WorkOrder struct {
	ID            string     `json:"id"`
	RequestID     string     `json:"request_id,omitempty"`
	EquipmentID   string     `json:"equipment_id,omitempty"`
	EquipmentName string     `json:"equipment_name,omitempty"`
	WorkType      string     `json:"work_type"`
	Technician    string     `json:"technician,omitempty"`
	Priority      string     `json:"priority"`
	Status        string     `json:"status"`
	ScheduledFor  *time.Time `json:"scheduled_for,omitempty"`
	CompletedAt   *time.Time `json:"completed_at,omitempty"`
	LabourCost    int64      `json:"labour_cost_cents"`
	PartsCost     int64      `json:"parts_cost_cents"`
	TotalCost     int64      `json:"total_cost_cents"`
	Notes         string     `json:"notes,omitempty"`
	CreatedAt     time.Time  `json:"created_at"`
}

type EquipmentAlert struct {
	ID            string     `json:"id"`
	Name          string     `json:"name"`
	Status        string     `json:"status"`
	NextServiceAt *time.Time `json:"next_service_at,omitempty"`
	DowntimeHours int        `json:"downtime_hours"`
	AlertType     string     `json:"alert_type"`
}

type SparePart struct {
	ID            string    `json:"id"`
	EquipmentID   string    `json:"equipment_id,omitempty"`
	Name          string    `json:"name"`
	PartNumber    string    `json:"part_number,omitempty"`
	Quantity      int       `json:"qty_on_hand"`
	ReorderLevel  int       `json:"reorder_level"`
	UnitCostCents int64     `json:"unit_cost_cents"`
	CreatedAt     time.Time `json:"created_at"`
}

type MaintenanceHistoryEntry struct {
	ID            string    `json:"id"`
	EquipmentID   string    `json:"equipment_id"`
	EquipmentName string    `json:"equipment_name"`
	WorkOrderID   string    `json:"work_order_id,omitempty"`
	Action        string    `json:"action"`
	Details       string    `json:"details,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
}

type AnalyticsSummary struct {
	TotalEquipment         int   `json:"total_equipment"`
	Operational            int   `json:"operational"`
	InMaintenance          int   `json:"in_maintenance"`
	Downtime               int   `json:"downtime"`
	UpcomingService        int   `json:"upcoming_service"`
	OpenRequests           int   `json:"open_requests"`
	OpenWorkOrders         int   `json:"open_work_orders"`
	TotalDowntimeHours     int   `json:"total_downtime_hours"`
	AverageMaintenanceCost int64 `json:"average_maintenance_cost_cents"`
}

type createEquipmentRequest struct {
	Name          string     `json:"name" binding:"required"`
	Category      string     `json:"category" binding:"required"`
	AssetType     string     `json:"asset_type" binding:"required"`
	Model         string     `json:"model"`
	SerialNumber  string     `json:"serial_number"`
	Manufacturer  string     `json:"manufacturer"`
	Location      string     `json:"location"`
	AssignedTo    string     `json:"assigned_to"`
	Status        string     `json:"status"`
	Notes         string     `json:"notes"`
	WarrantyUntil *time.Time `json:"warranty_until"`
	NextServiceAt *time.Time `json:"next_service_at"`
}

type createRequestInput struct {
	EquipmentID string `json:"equipment_id"`
	Title       string `json:"title" binding:"required"`
	RequestType string `json:"request_type" binding:"required"`
	Priority    string `json:"priority"`
	Description string `json:"description" binding:"required"`
}

type createWorkOrderInput struct {
	RequestID    string     `json:"request_id"`
	EquipmentID  string     `json:"equipment_id" binding:"required"`
	WorkType     string     `json:"work_type" binding:"required"`
	Technician   string     `json:"technician"`
	Priority     string     `json:"priority"`
	Status       string     `json:"status"`
	ScheduledFor *time.Time `json:"scheduled_for"`
	Notes        string     `json:"notes"`
}

func (h *Handler) CreateEquipment(c *gin.Context) {
	var req createEquipmentRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if strings.TrimSpace(req.Category) == "" {
		req.Category = "Equipment"
	}
	if strings.TrimSpace(req.AssetType) == "" {
		req.AssetType = "Equipment"
	}
	if strings.TrimSpace(req.Status) == "" {
		req.Status = "operational"
	}
	ctx := context.Background()
	row := h.DB.QueryRow(ctx, `
		INSERT INTO maintenance_equipment (
			name, category, asset_type, model, serial_number, manufacturer,
			location, assigned_to, status, notes, warranty_until, next_service_at
		) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
		RETURNING id, name, category, asset_type, model, serial_number, manufacturer,
			location, assigned_to, status, notes, last_service_at, next_service_at,
			warranty_until, downtime_hours, maintenance_cost_cents, created_at, updated_at`,
		req.Name, req.Category, req.AssetType, req.Model, req.SerialNumber,
		req.Manufacturer, req.Location, req.AssignedTo, req.Status,
		req.Notes, req.WarrantyUntil, req.NextServiceAt,
	)

	var equipment Equipment
	if err := row.Scan(
		&equipment.ID, &equipment.Name, &equipment.Category, &equipment.AssetType,
		&equipment.Model, &equipment.SerialNumber, &equipment.Manufacturer,
		&equipment.Location, &equipment.AssignedTo, &equipment.Status,
		&equipment.Notes, &equipment.LastServiceAt, &equipment.NextServiceAt,
		&equipment.WarrantyUntil, &equipment.DowntimeHours, &equipment.MaintenanceCost,
		&equipment.CreatedAt, &equipment.UpdatedAt,
	); err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	_, _ = h.DB.Exec(ctx, `INSERT INTO maintenance_history (equipment_id, action, details) VALUES (?1, 'equipment_created', ?2)`, equipment.ID, equipment.Name+" added to the maintenance register")
	if err := notifyMaintenanceRoles(ctx, h.DB, "New maintenance asset added", req.Name+" was added to the maintenance register."); err != nil {
		c.JSON(http.StatusCreated, equipment)
		return
	}

	c.JSON(http.StatusCreated, equipment)
}

func (h *Handler) ListEquipment(c *gin.Context) {
	status := strings.TrimSpace(c.Query("status"))
	query := `
		SELECT id, name, category, asset_type, model, serial_number, manufacturer,
			location, assigned_to, status, last_service_at, next_service_at,
			warranty_until, downtime_hours, maintenance_cost_cents, notes, created_at, updated_at
		FROM maintenance_equipment`
	args := []any{}
	if status != "" {
		query += " WHERE status = ?1"
		args = append(args, status)
	}
	query += " ORDER BY created_at DESC"

	rows, err := h.DB.Query(context.Background(), query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	equipment := []Equipment{}
	for rows.Next() {
		var item Equipment
		if err := rows.Scan(
			&item.ID, &item.Name, &item.Category, &item.AssetType,
			&item.Model, &item.SerialNumber, &item.Manufacturer,
			&item.Location, &item.AssignedTo, &item.Status,
			&item.LastServiceAt, &item.NextServiceAt, &item.WarrantyUntil,
			&item.DowntimeHours, &item.MaintenanceCost, &item.Notes,
			&item.CreatedAt, &item.UpdatedAt,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		equipment = append(equipment, item)
	}
	c.JSON(http.StatusOK, equipment)
}

func (h *Handler) GetEquipment(c *gin.Context) {
	id := c.Param("id")
	var item Equipment
	err := h.DB.QueryRow(context.Background(), `
		SELECT id, name, category, asset_type, model, serial_number, manufacturer,
			location, assigned_to, status, last_service_at, next_service_at,
			warranty_until, downtime_hours, maintenance_cost_cents, notes, created_at, updated_at
		FROM maintenance_equipment WHERE id = ?1`, id,
	).Scan(
		&item.ID, &item.Name, &item.Category, &item.AssetType,
		&item.Model, &item.SerialNumber, &item.Manufacturer,
		&item.Location, &item.AssignedTo, &item.Status,
		&item.LastServiceAt, &item.NextServiceAt, &item.WarrantyUntil,
		&item.DowntimeHours, &item.MaintenanceCost, &item.Notes,
		&item.CreatedAt, &item.UpdatedAt,
	)
	if err != nil {
		if err == sql.ErrNoRows {
			c.JSON(http.StatusNotFound, gin.H{"error": "equipment not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, item)
}

func (h *Handler) CreateRequest(c *gin.Context) {
	userID, exists := c.Get("user_id")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "user not authenticated"})
		return
	}
	userIDStr, _ := userID.(string)

	var req createRequestInput
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if strings.TrimSpace(req.Priority) == "" {
		req.Priority = "medium"
	}
	if strings.TrimSpace(req.RequestType) == "" {
		req.RequestType = "corrective"
	}

	ctx := context.Background()
	var item MaintenanceRequest
	err := h.DB.QueryRow(ctx, `
		INSERT INTO maintenance_requests (equipment_id, title, request_type, priority, requested_by, description, status)
		VALUES (NULLIF(?1, ''), ?2, ?3, ?4, ?5, ?6, 'open')
		RETURNING id, COALESCE(equipment_id, ''), title, request_type, priority, requested_by, description, status, requested_at`,
		req.EquipmentID, req.Title, req.RequestType, req.Priority, userIDStr, req.Description,
	).Scan(&item.ID, &item.EquipmentID, &item.Title, &item.RequestType, &item.Priority, &item.RequestedBy, &item.Description, &item.Status, &item.RequestedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if err := notifyMaintenanceRoles(ctx, h.DB, "Maintenance request submitted", req.Title+" is waiting for review."); err != nil {
		_ = err
	}
	if item.EquipmentID != "" {
		_, _ = h.DB.Exec(ctx, `INSERT INTO maintenance_history (equipment_id, action, details) VALUES (?1, 'request_created', ?2)`, item.EquipmentID, req.Title)
	}
	c.JSON(http.StatusCreated, item)
}

func (h *Handler) ListRequests(c *gin.Context) {
	query := `
		SELECT mr.id, COALESCE(mr.equipment_id, ''), COALESCE(me.name, ''), mr.title, mr.request_type,
			mr.priority, mr.requested_by, COALESCE(u.name, ''), mr.description,
			mr.status, mr.requested_at, mr.resolved_at
		FROM maintenance_requests mr
		LEFT JOIN maintenance_equipment me ON me.id = mr.equipment_id
		LEFT JOIN users u ON u.id = mr.requested_by
		ORDER BY mr.requested_at DESC`
	rows, err := h.DB.Query(context.Background(), query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	requests := []MaintenanceRequest{}
	for rows.Next() {
		var item MaintenanceRequest
		if err := rows.Scan(
			&item.ID, &item.EquipmentID, &item.EquipmentName, &item.Title,
			&item.RequestType, &item.Priority, &item.RequestedBy, &item.RequestedByName,
			&item.Description, &item.Status, &item.RequestedAt, &item.ResolvedAt,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		requests = append(requests, item)
	}
	c.JSON(http.StatusOK, requests)
}

func (h *Handler) CreateWorkOrder(c *gin.Context) {
	var req createWorkOrderInput
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if strings.TrimSpace(req.Priority) == "" {
		req.Priority = "medium"
	}
	if strings.TrimSpace(req.Status) == "" {
		req.Status = "scheduled"
	}
	if strings.TrimSpace(req.WorkType) == "" {
		req.WorkType = "corrective"
	}
	ctx := context.Background()
	var workOrder WorkOrder
	err := h.DB.QueryRow(ctx, `
		INSERT INTO maintenance_work_orders (request_id, equipment_id, work_type, technician, priority, status, scheduled_for, notes)
		VALUES (NULLIF(?1, ''), ?2, ?3, ?4, ?5, ?6, ?7, ?8)
		RETURNING id, COALESCE(request_id, ''), COALESCE(equipment_id, ''), work_type, technician, priority, status, scheduled_for, labour_cost_cents, parts_cost_cents, total_cost_cents, notes, created_at`,
		req.RequestID, req.EquipmentID, req.WorkType, req.Technician, req.Priority,
		req.Status, req.ScheduledFor, req.Notes,
	).Scan(
		&workOrder.ID, &workOrder.RequestID, &workOrder.EquipmentID, &workOrder.WorkType,
		&workOrder.Technician, &workOrder.Priority, &workOrder.Status,
		&workOrder.ScheduledFor, &workOrder.LabourCost, &workOrder.PartsCost,
		&workOrder.TotalCost, &workOrder.Notes, &workOrder.CreatedAt,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if err := notifyMaintenanceRoles(ctx, h.DB, "Maintenance work order created", "A new work order has been assigned for service."); err != nil {
		_ = err
	}
	_, _ = h.DB.Exec(ctx, `INSERT INTO maintenance_history (equipment_id, work_order_id, action, details) VALUES (?1, ?2, 'work_order_created', ?3)`, workOrder.EquipmentID, workOrder.ID, workOrder.WorkType+" work order created")
	c.JSON(http.StatusCreated, workOrder)
}

func (h *Handler) ListWorkOrders(c *gin.Context) {
	query := `
		SELECT mwo.id, COALESCE(mwo.request_id, ''), COALESCE(mwo.equipment_id, ''), COALESCE(me.name, ''),
			mwo.work_type, mwo.technician, mwo.priority, mwo.status, mwo.scheduled_for,
			mwo.completed_at, mwo.labour_cost_cents, mwo.parts_cost_cents, mwo.total_cost_cents,
			mwo.notes, mwo.created_at
		FROM maintenance_work_orders mwo
		LEFT JOIN maintenance_equipment me ON me.id = mwo.equipment_id
		ORDER BY mwo.created_at DESC`
	rows, err := h.DB.Query(context.Background(), query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	orders := []WorkOrder{}
	for rows.Next() {
		var item WorkOrder
		if err := rows.Scan(
			&item.ID, &item.RequestID, &item.EquipmentID, &item.EquipmentName,
			&item.WorkType, &item.Technician, &item.Priority, &item.Status,
			&item.ScheduledFor, &item.CompletedAt, &item.LabourCost,
			&item.PartsCost, &item.TotalCost, &item.Notes, &item.CreatedAt,
		); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		orders = append(orders, item)
	}
	c.JSON(http.StatusOK, orders)
}

func (h *Handler) ListAlerts(c *gin.Context) {
	query := `
		SELECT id, name, status, next_service_at, downtime_hours,
			CASE
				WHEN status = 'downtime' THEN 'downtime'
				WHEN next_service_at IS NOT NULL AND next_service_at <= datetime('now', '+7 days') THEN 'preventive'
				ELSE 'inspection'
			END AS alert_type
		FROM maintenance_equipment
		WHERE status = 'downtime'
		   OR (next_service_at IS NOT NULL AND next_service_at <= datetime('now', '+7 days'))
		ORDER BY next_service_at ASC NULLS LAST`
	rows, err := h.DB.Query(context.Background(), query)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()

	alerts := []EquipmentAlert{}
	for rows.Next() {
		var alert EquipmentAlert
		if err := rows.Scan(&alert.ID, &alert.Name, &alert.Status, &alert.NextServiceAt, &alert.DowntimeHours, &alert.AlertType); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		alerts = append(alerts, alert)
	}
	c.JSON(http.StatusOK, alerts)
}

func (h *Handler) CreateSparePart(c *gin.Context) {
	var req struct {
		EquipmentID   string `json:"equipment_id"`
		Name          string `json:"name" binding:"required"`
		PartNumber    string `json:"part_number"`
		Quantity      int    `json:"qty_on_hand" binding:"gte=0"`
		ReorderLevel  int    `json:"reorder_level" binding:"gte=0"`
		UnitCostCents int64  `json:"unit_cost_cents" binding:"gte=0"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	var part SparePart
	err := h.DB.QueryRow(context.Background(), `
		INSERT INTO maintenance_spare_parts (equipment_id, name, part_number, qty_on_hand, reorder_level, unit_cost_cents)
		VALUES (NULLIF(?1, ''), ?2, ?3, ?4, ?5, ?6)
		RETURNING id, COALESCE(equipment_id, ''), name, COALESCE(part_number, ''), qty_on_hand, reorder_level, unit_cost_cents, created_at`,
		req.EquipmentID, strings.TrimSpace(req.Name), req.PartNumber, req.Quantity, req.ReorderLevel, req.UnitCostCents,
	).Scan(&part.ID, &part.EquipmentID, &part.Name, &part.PartNumber, &part.Quantity, &part.ReorderLevel, &part.UnitCostCents, &part.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusCreated, part)
}

func (h *Handler) ListSpareParts(c *gin.Context) {
	rows, err := h.DB.Query(context.Background(), `
		SELECT id, COALESCE(equipment_id, ''), name, COALESCE(part_number, ''), qty_on_hand, reorder_level, unit_cost_cents, created_at
		FROM maintenance_spare_parts ORDER BY name`)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	parts := []SparePart{}
	for rows.Next() {
		var part SparePart
		if err := rows.Scan(&part.ID, &part.EquipmentID, &part.Name, &part.PartNumber, &part.Quantity, &part.ReorderLevel, &part.UnitCostCents, &part.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		parts = append(parts, part)
	}
	c.JSON(http.StatusOK, parts)
}

func (h *Handler) ListHistory(c *gin.Context) {
	query := `
		SELECT mh.id, mh.equipment_id, me.name, COALESCE(mh.work_order_id, ''), mh.action, COALESCE(mh.details, ''), mh.created_at
		FROM maintenance_history mh
		JOIN maintenance_equipment me ON me.id = mh.equipment_id`
	args := []any{}
	if equipmentID := strings.TrimSpace(c.Query("equipment_id")); equipmentID != "" {
		query += " WHERE mh.equipment_id = ?1"
		args = append(args, equipmentID)
	}
	query += " ORDER BY mh.created_at DESC LIMIT 250"
	rows, err := h.DB.Query(context.Background(), query, args...)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	defer rows.Close()
	history := []MaintenanceHistoryEntry{}
	for rows.Next() {
		var entry MaintenanceHistoryEntry
		if err := rows.Scan(&entry.ID, &entry.EquipmentID, &entry.EquipmentName, &entry.WorkOrderID, &entry.Action, &entry.Details, &entry.CreatedAt); err != nil {
			c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
			return
		}
		history = append(history, entry)
	}
	c.JSON(http.StatusOK, history)
}

func (h *Handler) UpdateEquipmentStatus(c *gin.Context) {
	var req struct {
		Status        string     `json:"status" binding:"required,oneof=operational maintenance downtime retired"`
		DowntimeHours *int       `json:"downtime_hours" binding:"omitempty,gte=0"`
		NextServiceAt *time.Time `json:"next_service_at"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	var item Equipment
	err := h.DB.QueryRow(context.Background(), `
		UPDATE maintenance_equipment
		SET status = ?2, downtime_hours = COALESCE(?3, downtime_hours),
			next_service_at = COALESCE(?4, next_service_at), updated_at = CURRENT_TIMESTAMP
		WHERE id = ?1
		RETURNING id, name, category, asset_type, status, downtime_hours, next_service_at`,
		c.Param("id"), req.Status, req.DowntimeHours, req.NextServiceAt,
	).Scan(&item.ID, &item.Name, &item.Category, &item.AssetType, &item.Status, &item.DowntimeHours, &item.NextServiceAt)
	if err != nil {
		if err == sql.ErrNoRows {
			c.JSON(http.StatusNotFound, gin.H{"error": "equipment not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	_, _ = h.DB.Exec(context.Background(), `
		INSERT INTO maintenance_history (equipment_id, action, details) VALUES (?1, 'status_updated', ?2)`,
		item.ID, "Equipment status set to "+item.Status,
	)
	c.JSON(http.StatusOK, item)
}

func (h *Handler) UpdateWorkOrder(c *gin.Context) {
	var req struct {
		Status     string `json:"status" binding:"omitempty,oneof=scheduled in_progress completed cancelled"`
		Technician string `json:"technician"`
		LabourCost *int64 `json:"labour_cost_cents" binding:"omitempty,gte=0"`
		PartsCost  *int64 `json:"parts_cost_cents" binding:"omitempty,gte=0"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	var previousStatus string
	var equipmentID string
	if err := h.DB.QueryRow(context.Background(), `SELECT status, equipment_id FROM maintenance_work_orders WHERE id = ?1`, c.Param("id")).Scan(&previousStatus, &equipmentID); err != nil {
		if err == sql.ErrNoRows {
			c.JSON(http.StatusNotFound, gin.H{"error": "work order not found"})
			return
		}
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	var order WorkOrder
	err := h.DB.QueryRow(context.Background(), `
		UPDATE maintenance_work_orders
		SET status = COALESCE(NULLIF(?2, ''), status), technician = COALESCE(NULLIF(?3, ''), technician),
			labour_cost_cents = COALESCE(?4, labour_cost_cents), parts_cost_cents = COALESCE(?5, parts_cost_cents),
			total_cost_cents = COALESCE(?4, labour_cost_cents) + COALESCE(?5, parts_cost_cents),
			completed_at = CASE WHEN COALESCE(NULLIF(?2, ''), status) = 'completed' THEN CURRENT_TIMESTAMP ELSE completed_at END
		WHERE id = ?1
		RETURNING id, COALESCE(request_id, ''), COALESCE(equipment_id, ''), work_type, technician, priority, status, scheduled_for,
			completed_at, labour_cost_cents, parts_cost_cents, total_cost_cents, notes, created_at`,
		c.Param("id"), req.Status, req.Technician, req.LabourCost, req.PartsCost,
	).Scan(&order.ID, &order.RequestID, &order.EquipmentID, &order.WorkType, &order.Technician, &order.Priority, &order.Status, &order.ScheduledFor, &order.CompletedAt, &order.LabourCost, &order.PartsCost, &order.TotalCost, &order.Notes, &order.CreatedAt)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	if order.Status == "completed" && previousStatus != "completed" {
		_, _ = h.DB.Exec(context.Background(), `
			UPDATE maintenance_equipment SET maintenance_cost_cents = maintenance_cost_cents + ?2,
				last_service_at = CURRENT_TIMESTAMP, status = CASE WHEN status IN ('maintenance', 'downtime') THEN 'operational' ELSE status END,
				updated_at = CURRENT_TIMESTAMP WHERE id = ?1`, equipmentID, order.TotalCost)
		if order.RequestID != "" {
			_, _ = h.DB.Exec(context.Background(), `UPDATE maintenance_requests SET status = 'completed', resolved_at = CURRENT_TIMESTAMP WHERE id = ?1`, order.RequestID)
		}
	}
	_, _ = h.DB.Exec(context.Background(), `
		INSERT INTO maintenance_history (equipment_id, work_order_id, action, details)
		VALUES (?1, ?2, 'work_order_updated', ?3)`, equipmentID, order.ID, "Work order status: "+order.Status)
	c.JSON(http.StatusOK, order)
}

func (h *Handler) Analytics(c *gin.Context) {
	var summary AnalyticsSummary
	err := h.DB.QueryRow(context.Background(), `
		SELECT
			COUNT(*) AS total_equipment,
			COALESCE(SUM(CASE WHEN status = 'operational' THEN 1 ELSE 0 END), 0) AS operational,
			COALESCE(SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END), 0) AS in_maintenance,
			COALESCE(SUM(CASE WHEN status = 'downtime' THEN 1 ELSE 0 END), 0) AS downtime,
			COALESCE(SUM(CASE WHEN next_service_at IS NOT NULL AND next_service_at <= datetime('now', '+7 days') THEN 1 ELSE 0 END), 0) AS upcoming_service,
			(SELECT COUNT(*) FROM maintenance_requests WHERE status = 'open') AS open_requests,
			(SELECT COUNT(*) FROM maintenance_work_orders WHERE status IN ('scheduled', 'in_progress')) AS open_work_orders,
			COALESCE(SUM(downtime_hours), 0) AS total_downtime_hours,
			COALESCE(AVG(maintenance_cost_cents), 0) AS average_maintenance_cost_cents
		FROM maintenance_equipment`,
	).Scan(
		&summary.TotalEquipment,
		&summary.Operational,
		&summary.InMaintenance,
		&summary.Downtime,
		&summary.UpcomingService,
		&summary.OpenRequests,
		&summary.OpenWorkOrders,
		&summary.TotalDowntimeHours,
		&summary.AverageMaintenanceCost,
	)
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}
	c.JSON(http.StatusOK, summary)
}

func notifyMaintenanceRoles(ctx context.Context, db *db.DB, title, message string) error {
	return notifications.NotifyRoles(ctx, db, []string{"admin", "manager", "procurement"}, notifications.Maintenance, title, message, "/maintenance")
}
