package models

import "time"

type Role struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
}

type Permission struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Description string `json:"description"`
}

type Store struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Location  string    `json:"location"`
	CreatedAt time.Time `json:"created_at"`
}

type User struct {
	ID           string    `json:"id"`
	Name         string    `json:"name"`
	Email        string    `json:"email"`
	PasswordHash string    `json:"-"`
	RoleID       string    `json:"role_id"`
	RoleName     string    `json:"role_name,omitempty"`
	StoreID      string    `json:"store_id"`
	StoreName    string    `json:"store_name,omitempty"`
	Status       string    `json:"status"` // "active" or "suspended"
	Active       bool      `json:"active"` // kept for backward compatibility / convenience
	CreatedAt    time.Time `json:"created_at"`
}

type Category struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type Product struct {
	ID                   string  `json:"id"`
	SKU                  string  `json:"sku"`
	Name                 string  `json:"name"`
	CategoryID           *string `json:"category_id"`
	CategoryName         string  `json:"category_name,omitempty"`
	PriceCents           int64   `json:"price_cents"`
	CostCents            int64   `json:"cost_cents"`
	StockQty             int     `json:"stock_qty"` // aggregated over all warehouses
	PendingInspectionQty int     `json:"pending_inspection_qty"`
	ReorderLevel         int     `json:"reorder_level"`
	SupplierID           *string `json:"supplier_id,omitempty"`
	SupplierName         string  `json:"supplier_name,omitempty"`
	Barcode              *string `json:"barcode"`
	Unit                 string  `json:"unit"`
	Active               bool    `json:"active"`
}

type StockLevel struct {
	ProductID        string `json:"product_id"`
	ProductName      string `json:"product_name,omitempty"`
	WarehouseID      string `json:"warehouse_id"`
	WarehouseName    string `json:"warehouse_name,omitempty"`
	QuantityOnHand   int    `json:"quantity_on_hand"`
	QuantityReserved int    `json:"quantity_reserved"`
}

type StockMovement struct {
	ID            string    `json:"id"`
	ProductID     string    `json:"product_id"`
	ProductName   string    `json:"product_name,omitempty"`
	WarehouseID   string    `json:"warehouse_id"`
	WarehouseName string    `json:"warehouse_name,omitempty"`
	MovementType  string    `json:"movement_type"` // sale, purchase, adjustment, transfer, return
	Quantity      int       `json:"quantity"`      // positive for restock/returns, negative for sales
	ReferenceType string    `json:"reference_type,omitempty"`
	ReferenceID   *string   `json:"reference_id,omitempty"`
	CreatedBy     string    `json:"created_by"`
	CreatedByName string    `json:"created_by_name,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
}

type PaymentInput struct {
	Method      string  `json:"method" binding:"required,oneof=cash card mpesa other"`
	AmountCents int64   `json:"amount_cents" binding:"required,gt=0"`
	Reference   *string `json:"reference"`
}

type CreateSaleRequest struct {
	Items               []SaleItemInput `json:"items" binding:"required,min=1"`
	Payments            []PaymentInput  `json:"payments" binding:"required,min=1"`
	TerminalID          string          `json:"terminal_id"`
	LocalTransactionID  string          `json:"local_transaction_id"`
	DeviceID            string          `json:"device_id"`
	DiscountCents       int64           `json:"discount_cents"`
	TaxCents            int64           `json:"tax_cents"`
	AmountTenderedCents *int64          `json:"amount_tendered_cents"`
	CustomerName        string          `json:"customer_name"`
	CustomerPhone       string          `json:"customer_phone"`
	Notes               string          `json:"notes"`
}

type SaleItemInput struct {
	ProductID      string `json:"product_id" binding:"required"`
	Quantity       int    `json:"quantity" binding:"required,gt=0"`
	UnitPriceCents *int64 `json:"unit_price_cents" binding:"omitempty,gte=0"`
}

type SaleItem struct {
	ID             string `json:"id"`
	SaleID         string `json:"sale_id"`
	ProductID      string `json:"product_id"`
	ProductName    string `json:"product_name"`
	Unit           string `json:"unit"`
	UnitPriceCents int64  `json:"unit_price_cents"`
	Quantity       int    `json:"quantity"`
	LineTotalCents int64  `json:"line_total_cents"`
}

type Payment struct {
	ID          string  `json:"id"`
	SaleID      string  `json:"sale_id"`
	Method      string  `json:"method"`
	AmountCents int64   `json:"amount_cents"`
	Reference   *string `json:"reference"`
}

type Sale struct {
	ID                  string     `json:"id"`
	ReceiptNo           string     `json:"receipt_no"`
	LocalTransactionID  string     `json:"local_transaction_id,omitempty"`
	DeviceID            string     `json:"device_id,omitempty"`
	StoreID             string     `json:"store_id"`
	StoreName           string     `json:"store_name,omitempty"`
	CashierID           string     `json:"cashier_id"`
	CashierName         string     `json:"cashier_name,omitempty"`
	SubtotalCents       int64      `json:"subtotal_cents"`
	DiscountCents       int64      `json:"discount_cents"`
	TaxCents            int64      `json:"tax_cents"`
	TotalCents          int64      `json:"total_cents"`
	PaymentMethod       string     `json:"payment_method"` // main/first method
	CustomerName        string     `json:"customer_name,omitempty"`
	CustomerPhone       string     `json:"customer_phone,omitempty"`
	Notes               string     `json:"notes,omitempty"`
	AmountTenderedCents *int64     `json:"amount_tendered_cents,omitempty"`
	ChangeCents         *int64     `json:"change_cents,omitempty"`
	Status              string     `json:"status"` // completed, voided, refunded
	Printed             bool       `json:"printed"`
	CreatedAt           time.Time  `json:"created_at"`
	Items               []SaleItem `json:"items,omitempty"`
	Payments            []Payment  `json:"payments,omitempty"`
}

type SaleReturnItem struct {
	ID                string `json:"id"`
	ReturnID          string `json:"return_id"`
	ProductID         string `json:"product_id"`
	ProductName       string `json:"product_name,omitempty"`
	Quantity          int    `json:"quantity"`
	RefundAmountCents int64  `json:"refund_amount_cents"`
}

type SaleReturn struct {
	ID             string           `json:"id"`
	SaleID         string           `json:"sale_id"`
	ReceiptNo      string           `json:"receipt_no,omitempty"`
	ReturnedBy     string           `json:"returned_by"`
	ReturnedByName string           `json:"returned_by_name,omitempty"`
	Reason         string           `json:"reason"`
	CreatedAt      time.Time        `json:"created_at"`
	Items          []SaleReturnItem `json:"items,omitempty"`
}

type Supplier struct {
	ID           string    `json:"id"`
	Name         string    `json:"name"`
	Contact      string    `json:"contact"`
	PaymentTerms string    `json:"payment_terms"`
	LeadTimeDays int       `json:"lead_time_days"`
	CreatedAt    time.Time `json:"created_at"`
}

type PurchaseRequisitionItem struct {
	ID                string `json:"id"`
	PRID              string `json:"pr_id"`
	ProductID         string `json:"product_id"`
	ProductName       string `json:"product_name,omitempty"`
	QuantityRequested int    `json:"quantity_requested"`
	EstimatedUnitCost int64  `json:"estimated_unit_cost"`
}

type PurchaseRequisition struct {
	ID              string                    `json:"id"`
	RequestedBy     string                    `json:"requested_by"`
	RequestedByName string                    `json:"requested_by_name,omitempty"`
	StoreID         string                    `json:"store_id"`
	StoreName       string                    `json:"store_name,omitempty"`
	Status          string                    `json:"status"` // draft, pending_approval, approved, converted_to_lpo, rejected
	Notes           string                    `json:"notes"`
	CreatedAt       time.Time                 `json:"created_at"`
	Items           []PurchaseRequisitionItem `json:"items,omitempty"`
}

type LPOItem struct {
	ID               string `json:"id"`
	LPOID            string `json:"lpo_id"`
	ProductID        string `json:"product_id,omitempty"`
	ProductName      string `json:"product_name,omitempty"`
	Unit             string `json:"unit"`
	QuantityOrdered  int    `json:"quantity_ordered"`
	QuantityReceived int    `json:"quantity_received"`
	UnitCost         int64  `json:"unit_cost"`
	LineTotal        int64  `json:"line_total"`
}

type LocalPurchaseOrder struct {
	ID            string    `json:"id"`
	PRID          *string   `json:"pr_id,omitempty"`
	SupplierID    string    `json:"supplier_id"`
	SupplierName  string    `json:"supplier_name,omitempty"`
	Status        string    `json:"status"` // draft, sent, partially_received, received, cancelled
	ExpectedDate  time.Time `json:"expected_date"`
	TotalAmount   int64     `json:"total_amount"`
	CreatedBy     string    `json:"created_by"`
	CreatedByName string    `json:"created_by_name,omitempty"`
	LPONumber     string    `json:"lpo_number"`
	CreatedAt     time.Time `json:"created_at"`
	Items         []LPOItem `json:"items,omitempty"`
}

type AuditLog struct {
	ID        string    `json:"id"`
	ActorID   string    `json:"actor_id"`
	ActorName string    `json:"actor_name,omitempty"`
	Action    string    `json:"action"`
	Entity    string    `json:"entity"`
	EntityID  string    `json:"entity_id"`
	Diff      string    `json:"diff,omitempty"`
	CreatedAt time.Time `json:"created_at"`
}

type Settings struct {
	Key   string `json:"key"`
	Value string `json:"value"` // JSON string representation
}
