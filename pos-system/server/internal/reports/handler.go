package reports

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	db "pos-server/internal/platform/database"

	"github.com/gin-gonic/gin"

	"pos-server/internal/platform/cache"
)

type ReportHandler struct {
	DB *db.DB
}

// cachedResponse helper to handle Redis/Memory caching
func (h *ReportHandler) cachedResponse(c *gin.Context, cacheKey string, ttl time.Duration, computeFn func() (interface{}, error)) {
	ctx := context.Background()
	if cachedData, found := cache.GetCache(ctx, cacheKey); found {
		var resp interface{}
		if err := json.Unmarshal(cachedData, &resp); err == nil {
			c.JSON(http.StatusOK, resp)
			return
		}
	}

	data, err := computeFn()
	if err != nil {
		c.JSON(http.StatusInternalServerError, gin.H{"error": err.Error()})
		return
	}

	serialized, err := json.Marshal(data)
	if err == nil {
		cache.SetCache(ctx, cacheKey, serialized, ttl)
	}

	c.JSON(http.StatusOK, data)
}

func (h *ReportHandler) StockValuation(c *gin.Context) {
	h.cachedResponse(c, "report:stock_valuation", 5*time.Minute, func() (interface{}, error) {
		rows, err := h.DB.Query(context.Background(), `
			SELECT
				COALESCE(cat.name, 'Uncategorized') as category_name,
				st.name as warehouse_name,
				SUM(sl.quantity_on_hand * p.cost_cents) as valuation_cents,
				SUM(sl.quantity_on_hand) as total_quantity
			FROM stock_levels sl
			JOIN products p ON sl.product_id = p.id
			JOIN stores st ON sl.warehouse_id = st.id
			LEFT JOIN categories cat ON p.category_id = cat.id
			WHERE p.active = TRUE
			GROUP BY cat.name, st.name
			ORDER BY cat.name, st.name`)
		if err != nil {
			return nil, err
		}
		defer rows.Close()

		type ValuationRow struct {
			CategoryName   string `json:"category_name"`
			WarehouseName  string `json:"warehouse_name"`
			ValuationCents int64  `json:"valuation_cents"`
			TotalQuantity  int    `json:"total_quantity"`
		}

		results := []ValuationRow{}
		for rows.Next() {
			var r ValuationRow
			if err := rows.Scan(&r.CategoryName, &r.WarehouseName, &r.ValuationCents, &r.TotalQuantity); err != nil {
				return nil, err
			}
			results = append(results, r)
		}
		return results, nil
	})
}

func (h *ReportHandler) StockMovements(c *gin.Context) {
	limit := c.DefaultQuery("limit", "20")
	n, err := strconv.Atoi(limit)
	if err != nil || n <= 0 {
		n = 20
	}
	if n > 200 {
		n = 200
	}

	cacheKey := "report:stock_movements:" + strconv.Itoa(n)
	h.cachedResponse(c, cacheKey, 2*time.Minute, func() (interface{}, error) {
		rows, err := h.DB.Query(context.Background(), `
			SELECT
				sm.id,
				p.id as product_id,
				p.name as product_name,
				COALESCE(cat.name, 'Uncategorized') as category_name,
				COALESCE(st.name, 'Main store') as warehouse_name,
				sm.movement_type,
				sm.change_qty,
				sm.reason,
				sm.reference_type,
				sm.reference_id,
				sm.created_at
			FROM stock_movements sm
			JOIN products p ON sm.product_id = p.id
			LEFT JOIN categories cat ON p.category_id = cat.id
			LEFT JOIN stores st ON sm.warehouse_id = st.id
			ORDER BY sm.created_at DESC
			LIMIT ?1`, n)
		if err != nil {
			return nil, err
		}
		defer rows.Close()

		type MovementRow struct {
			ID            string    `json:"id"`
			ProductID     string    `json:"product_id"`
			ProductName   string    `json:"product_name"`
			CategoryName  string    `json:"category_name"`
			WarehouseName string    `json:"warehouse_name"`
			MovementType  string    `json:"movement_type"`
			ChangeQty     int       `json:"change_qty"`
			Reason        string    `json:"reason"`
			ReferenceType string    `json:"reference_type,omitempty"`
			ReferenceID   *string   `json:"reference_id,omitempty"`
			CreatedAt     time.Time `json:"created_at"`
		}

		results := []MovementRow{}
		for rows.Next() {
			var r MovementRow
			if err := rows.Scan(&r.ID, &r.ProductID, &r.ProductName, &r.CategoryName, &r.WarehouseName, &r.MovementType, &r.ChangeQty, &r.Reason, &r.ReferenceType, &r.ReferenceID, &r.CreatedAt); err != nil {
				return nil, err
			}
			results = append(results, r)
		}
		return results, nil
	})
}

func (h *ReportHandler) StockTurnover(c *gin.Context) {
	daysStr := c.DefaultQuery("days", "30")
	days, _ := strconv.Atoi(daysStr)
	if days <= 0 {
		days = 30
	}

	cacheKey := "report:stock_turnover:" + daysStr
	h.cachedResponse(c, cacheKey, 5*time.Minute, func() (interface{}, error) {
		startDate := time.Now().AddDate(0, 0, -days)

		// Query COGS (cost of goods sold) and average inventory value
		// Average inventory value is computed as: average of (start stock and end stock) per product, or current stock as a proxy
		rows, err := h.DB.Query(context.Background(), `
			WITH cogs_calc AS (
				-- Cost of Goods Sold over the period (sales)
				SELECT
					sm.product_id,
					SUM(ABS(sm.change_qty) * p.cost_cents) as cogs_cents
				FROM stock_movements sm
				JOIN products p ON sm.product_id = p.id
				WHERE sm.movement_type = 'sale' AND sm.created_at >= ?1
				GROUP BY sm.product_id
			),
			inv_val AS (
				-- Current inventory valuation as a proxy for average inventory
				SELECT
					product_id,
					SUM(quantity_on_hand * cost_cents) as value_cents
				FROM stock_levels sl
				JOIN products p ON sl.product_id = p.id
				GROUP BY product_id
			)
			SELECT
				COALESCE(cat.name, 'Uncategorized') as category_name,
				SUM(COALESCE(cc.cogs_cents, 0)) as cogs_total,
				SUM(COALESCE(iv.value_cents, 0)) as avg_inventory_total
			FROM products p
			LEFT JOIN cogs_calc cc ON p.id = cc.product_id
			LEFT JOIN inv_val iv ON p.id = iv.product_id
			LEFT JOIN categories cat ON p.category_id = cat.id
			WHERE p.active = TRUE
			GROUP BY cat.name`, startDate)
		if err != nil {
			return nil, err
		}
		defer rows.Close()

		type TurnoverRow struct {
			CategoryName      string  `json:"category_name"`
			COGSTotal         int64   `json:"cogs_total"`
			AvgInventoryTotal int64   `json:"avg_inventory_total"`
			TurnoverRatio     float64 `json:"turnover_ratio"`
		}

		results := []TurnoverRow{}
		for rows.Next() {
			var r TurnoverRow
			if err := rows.Scan(&r.CategoryName, &r.COGSTotal, &r.AvgInventoryTotal); err != nil {
				return nil, err
			}
			if r.AvgInventoryTotal > 0 {
				r.TurnoverRatio = float64(r.COGSTotal) / float64(r.AvgInventoryTotal)
			} else if r.COGSTotal > 0 {
				r.TurnoverRatio = 99.9 // fallback if inventory is 0 but sales existed
			}
			results = append(results, r)
		}
		return results, nil
	})
}

func (h *ReportHandler) SlowMovingStock(c *gin.Context) {
	daysStr := c.DefaultQuery("days", "30")
	days, _ := strconv.Atoi(daysStr)
	if days <= 0 {
		days = 30
	}

	cacheKey := "report:slow_moving:" + daysStr
	h.cachedResponse(c, cacheKey, 5*time.Minute, func() (interface{}, error) {
		startDate := time.Now().AddDate(0, 0, -days)

		rows, err := h.DB.Query(context.Background(), `
			SELECT
				p.id,
				p.sku,
				p.name,
				COALESCE(cat.name, 'Uncategorized') as category_name,
				SUM(COALESCE(sl.quantity_on_hand, 0)) as stock_on_hand,
				COALESCE(SUM(ABS(sm.change_qty)), 0) as units_sold
			FROM products p
			LEFT JOIN stock_levels sl ON p.id = sl.product_id
			LEFT JOIN stock_movements sm ON p.id = sm.product_id AND sm.movement_type = 'sale' AND sm.created_at >= ?1
			LEFT JOIN categories cat ON p.category_id = cat.id
			WHERE p.active = TRUE
			GROUP BY p.id, p.sku, p.name, cat.name
			HAVING COALESCE(SUM(ABS(sm.change_qty)), 0) < 5 -- Sold less than 5 units
			ORDER BY units_sold ASC, stock_on_hand DESC
			LIMIT 100`, startDate)
		if err != nil {
			return nil, err
		}
		defer rows.Close()

		type SlowStockRow struct {
			ProductID    string `json:"product_id"`
			SKU          string `json:"sku"`
			ProductName  string `json:"product_name"`
			CategoryName string `json:"category_name"`
			StockOnHand  int    `json:"stock_on_hand"`
			UnitsSold    int    `json:"units_sold"`
		}

		results := []SlowStockRow{}
		for rows.Next() {
			var r SlowStockRow
			if err := rows.Scan(&r.ProductID, &r.SKU, &r.ProductName, &r.CategoryName, &r.StockOnHand, &r.UnitsSold); err != nil {
				return nil, err
			}
			results = append(results, r)
		}
		return results, nil
	})
}

func (h *ReportHandler) ABCAnalysis(c *gin.Context) {
	h.cachedResponse(c, "report:abc_analysis", 5*time.Minute, func() (interface{}, error) {
		rows, err := h.DB.Query(context.Background(), `
			WITH product_sales AS (
				-- Total revenue per product
				SELECT
					p.id,
					p.sku,
					p.name,
					SUM(si.line_total_cents) as revenue_cents
				FROM products p
				JOIN sale_items si ON p.id = si.product_id
				JOIN sales s ON si.sale_id = s.id
				WHERE s.status = 'completed'
				GROUP BY p.id, p.sku, p.name
			),
			cumulative_sales AS (
				SELECT
					id, sku, name, revenue_cents,
					SUM(revenue_cents) OVER (ORDER BY revenue_cents DESC) as running_total,
					SUM(revenue_cents) OVER () as total_revenue
				FROM product_sales
			)
			SELECT
				id, sku, name, revenue_cents,
				CASE 
					WHEN total_revenue = 0 THEN 'C'
					WHEN running_total <= total_revenue * 0.80 THEN 'A'
					WHEN running_total <= total_revenue * 0.95 THEN 'B'
					ELSE 'C'
				END as class
			FROM cumulative_sales
			ORDER BY revenue_cents DESC`)
		if err != nil {
			return nil, err
		}
		defer rows.Close()

		type ABCRow struct {
			ProductID    string `json:"product_id"`
			SKU          string `json:"sku"`
			ProductName  string `json:"product_name"`
			RevenueCents int64  `json:"revenue_cents"`
			Class        string `json:"class"` // A, B, C
		}

		results := []ABCRow{}
		for rows.Next() {
			var r ABCRow
			if err := rows.Scan(&r.ProductID, &r.SKU, &r.ProductName, &r.RevenueCents, &r.Class); err != nil {
				return nil, err
			}
			results = append(results, r)
		}
		return results, nil
	})
}

func (h *ReportHandler) ReorderSuggestions(c *gin.Context) {
	h.cachedResponse(c, "report:reorder_suggestions", 5*time.Minute, func() (interface{}, error) {
		// Avg daily sales: sum(sale quantity) in last 30 days / 30.
		// Lead time days: average of supplier lead_time_days or default to 3 days.
		rows, err := h.DB.Query(context.Background(), `
			WITH daily_sales AS (
				SELECT
					product_id,
					COALESCE(SUM(ABS(change_qty)) / 30.0, 0.1) as avg_daily_sales
				FROM stock_movements
				WHERE movement_type = 'sale' AND created_at >= datetime('now', '-30 days')
				GROUP BY product_id
			)
			SELECT
				p.id,
				p.sku,
				p.name,
				COALESCE(cat.name, 'Uncategorized') as category_name,
				SUM(COALESCE(sl.quantity_on_hand, 0)) as stock_on_hand,
				p.reorder_level,
				COALESCE(ds.avg_daily_sales, 0.1) as avg_daily_sales,
				COALESCE(sup.lead_time_days, 3) as lead_time_days
			FROM products p
			LEFT JOIN stock_levels sl ON p.id = sl.product_id
			LEFT JOIN daily_sales ds ON p.id = ds.product_id
			LEFT JOIN categories cat ON p.category_id = cat.id
			-- Simple link to supplier by looking at last LPO, default to first supplier if none
			LEFT JOIN LATERAL (
				SELECT lpo.supplier_id 
				FROM local_purchase_orders lpo
				JOIN lpo_items lpi ON lpo.id = lpi.lpo_id
				WHERE lpi.product_id = p.id
				ORDER BY lpo.created_at DESC LIMIT 1
			) last_lpo ON TRUE
			LEFT JOIN suppliers sup ON last_lpo.supplier_id = sup.id
			WHERE p.active = TRUE
			GROUP BY p.id, p.sku, p.name, cat.name, p.reorder_level, ds.avg_daily_sales, sup.lead_time_days
			HAVING SUM(COALESCE(sl.quantity_on_hand, 0)) <= p.reorder_level
			ORDER BY stock_on_hand ASC`)
		if err != nil {
			return nil, err
		}
		defer rows.Close()

		type SuggestionRow struct {
			ProductID      string  `json:"product_id"`
			SKU            string  `json:"sku"`
			ProductName    string  `json:"product_name"`
			CategoryName   string  `json:"category_name"`
			StockOnHand    int     `json:"stock_on_hand"`
			ReorderLevel   int     `json:"reorder_level"`
			SuggestedOrder int     `json:"suggested_order_qty"`
			AvgDailySales  float64 `json:"avg_daily_sales"`
			LeadTimeDays   int     `json:"lead_time_days"`
		}

		results := []SuggestionRow{}
		for rows.Next() {
			var r SuggestionRow
			if err := rows.Scan(&r.ProductID, &r.SKU, &r.ProductName, &r.CategoryName, &r.StockOnHand, &r.ReorderLevel, &r.AvgDailySales, &r.LeadTimeDays); err != nil {
				return nil, err
			}

			// calculation: (daily sales * lead time) - stock_on_hand
			suggested := int(r.AvgDailySales*float64(r.LeadTimeDays)) - r.StockOnHand
			if suggested <= 0 {
				suggested = r.ReorderLevel * 2 // fallback default suggestion
			}
			if suggested < 5 {
				suggested = 5 // minimum order quantity
			}
			r.SuggestedOrder = suggested
			results = append(results, r)
		}
		return results, nil
	})
}

func (h *ReportHandler) SalesAnalysis(c *gin.Context) {
	period := c.DefaultQuery("period", "day") // day, week, month

	cacheKey := "report:sales_analysis:" + period
	h.cachedResponse(c, cacheKey, 5*time.Minute, func() (interface{}, error) {
		truncExpression := "datetime(created_at, 'start of day')"
		if period == "week" {
			truncExpression = "datetime(created_at, '-' || ((CAST(strftime('%w', created_at) AS INTEGER) + 6) % 7) || ' days', 'start of day')"
		} else if period == "month" {
			truncExpression = "datetime(created_at, 'start of month')"
		}

		rows, err := h.DB.Query(context.Background(), `
			SELECT
				`+truncExpression+` as label_time,
				SUM(total_cents) as revenue_cents,
				COUNT(*) as transactions_count,
				SUM(subtotal_cents - total_cents) as discounts_cents
			FROM sales
			WHERE status = 'completed' AND created_at >= datetime('now', '-6 months')
			GROUP BY label_time
			ORDER BY label_time ASC`)
		if err != nil {
			return nil, err
		}
		defer rows.Close()

		type SalesRow struct {
			LabelTime         time.Time `json:"label_time"`
			RevenueCents      int64     `json:"revenue_cents"`
			TransactionsCount int       `json:"transactions_count"`
			DiscountsCents    int64     `json:"discounts_cents"`
		}

		results := []SalesRow{}
		for rows.Next() {
			var r SalesRow
			var labelTime string
			if err := rows.Scan(&labelTime, &r.RevenueCents, &r.TransactionsCount, &r.DiscountsCents); err != nil {
				return nil, err
			}
			r.LabelTime, err = time.Parse("2006-01-02 15:04:05", labelTime)
			if err != nil {
				return nil, err
			}
			results = append(results, r)
		}
		return results, nil
	})
}
