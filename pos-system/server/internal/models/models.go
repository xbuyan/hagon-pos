package models

import "time"

type Role string

const (
	RoleAdmin   Role = "admin"
	RoleManager Role = "manager"
)

type User struct {
	ID           string    `json:"id"`
	Name         string    `json:"name"`
	Email        string    `json:"email"`
	PasswordHash string    `json:"-"`
	Role         Role      `json:"role"`
	Active       bool      `json:"active"`
	CreatedAt    time.Time `json:"created_at"`
}

type Category struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type Product struct {
	ID           string  `json:"id"`
	SKU          string  `json:"sku"`
	Name         string  `json:"name"`
	CategoryID   *string `json:"category_id"`
	PriceCents   int64   `json:"price_cents"`
	CostCents    int64   `json:"cost_cents"`
	StockQty     int     `json:"stock_qty"`
	ReorderLevel int     `json:"reorder_level"`
	Active       bool    `json:"active"`
}

type SaleItemInput struct {
	ProductID string `json:"product_id" binding:"required"`
	Quantity  int    `json:"quantity" binding:"required,gt=0"`
}

type CreateSaleRequest struct {
	Items                []SaleItemInput `json:"items" binding:"required,dive"`
	DiscountCents        int64           `json:"discount_cents"`
	TaxCents             int64           `json:"tax_cents"`
	PaymentMethod        string          `json:"payment_method" binding:"required,oneof=cash card mpesa other"`
	AmountTenderedCents  *int64          `json:"amount_tendered_cents"`
}

type SaleItem struct {
	ID             string `json:"id"`
	ProductID      string `json:"product_id"`
	ProductName    string `json:"product_name"`
	UnitPriceCents int64  `json:"unit_price_cents"`
	Quantity       int    `json:"quantity"`
	LineTotalCents int64  `json:"line_total_cents"`
}

type Sale struct {
	ID                  string     `json:"id"`
	ReceiptNo           string     `json:"receipt_no"`
	CashierID           string     `json:"cashier_id"`
	SubtotalCents       int64      `json:"subtotal_cents"`
	DiscountCents       int64      `json:"discount_cents"`
	TaxCents            int64      `json:"tax_cents"`
	TotalCents          int64      `json:"total_cents"`
	PaymentMethod       string     `json:"payment_method"`
	AmountTenderedCents *int64     `json:"amount_tendered_cents,omitempty"`
	ChangeCents         *int64     `json:"change_cents,omitempty"`
	Status              string     `json:"status"`
	Printed             bool       `json:"printed"`
	CreatedAt           time.Time  `json:"created_at"`
	Items               []SaleItem `json:"items,omitempty"`
}
