package pdf

import (
	"bytes"
	"fmt"
	"strconv"

	"github.com/jung-kurt/gofpdf"

	"pos-server/internal/models"
)

// formatMoneyKES formats integer cents to KES display format
func formatMoneyKES(cents int64) string {
	return fmt.Sprintf("KES %.2f", float64(cents)/100.0)
}

// GenerateReceiptPDF generates a compact thermal-style receipt PDF
func GenerateReceiptPDF(sale models.Sale, storeName, receiptFooter string) ([]byte, error) {
	// 80mm width thermal roll format is roughly 226 points (1mm = 2.83 points)
	// We'll use 80mm width and let height expand based on items, say 150-250mm
	width := 80.0
	itemHeight := 10.0
	baseHeight := 90.0
	dynamicHeight := baseHeight + float64(len(sale.Items))*itemHeight + float64(len(sale.Payments))*5.0

	pdf := gofpdf.NewCustom(&gofpdf.InitType{
		UnitStr: "mm",
		Size:    gofpdf.SizeType{Wd: width, Ht: dynamicHeight},
	})

	pdf.SetMargins(5, 7, 5)
	pdf.AddPage()

	// Title / Header
	pdf.SetFont("Helvetica", "B", 12)
	pdf.CellFormat(width-10, 6, storeName, "", 1, "C", false, 0, "")
	pdf.SetFont("Helvetica", "", 8)
	pdf.CellFormat(width-10, 4, "Point of Sale Receipt", "", 1, "C", false, 0, "")
	pdf.Ln(2)

	// Details
	pdf.SetFont("Helvetica", "", 7)
	pdf.CellFormat(width-10, 3.5, fmt.Sprintf("Receipt: %s", sale.ReceiptNo), "", 1, "L", false, 0, "")
	pdf.CellFormat(width-10, 3.5, fmt.Sprintf("Date: %s", sale.CreatedAt.Format("2006-01-02 15:04")), "", 1, "L", false, 0, "")
	pdf.CellFormat(width-10, 3.5, fmt.Sprintf("Cashier: %s", sale.CashierName), "", 1, "L", false, 0, "")
	if sale.CustomerName != "" {
		pdf.CellFormat(width-10, 3.5, fmt.Sprintf("Customer: %s", sale.CustomerName), "", 1, "L", false, 0, "")
	}
	pdf.CellFormat(width-10, 3.5, fmt.Sprintf("Status: %s", sale.Status), "", 1, "L", false, 0, "")
	pdf.Ln(2)

	// Divider
	pdf.Line(5, pdf.GetY(), width-5, pdf.GetY())
	pdf.Ln(1)

	// Item headers
	pdf.SetFont("Helvetica", "B", 7)
	pdf.CellFormat(36, 4, "Item", "", 0, "L", false, 0, "")
	pdf.CellFormat(10, 4, "Qty", "", 0, "C", false, 0, "")
	pdf.CellFormat(24, 4, "Total", "", 1, "R", false, 0, "")
	pdf.SetFont("Helvetica", "", 7)

	for _, item := range sale.Items {
		// Calculate wrapped height or truncate name to fit layout
		name := item.ProductName
		if len(name) > 24 {
			name = name[:21] + "..."
		}
		pdf.CellFormat(36, 4.5, name, "", 0, "L", false, 0, "")
		pdf.CellFormat(10, 4.5, strconv.Itoa(item.Quantity), "", 0, "C", false, 0, "")
		pdf.CellFormat(24, 4.5, formatMoneyKES(item.LineTotalCents), "", 1, "R", false, 0, "")
	}
	pdf.Ln(1)
	pdf.Line(5, pdf.GetY(), width-5, pdf.GetY())
	pdf.Ln(1)

	// Totals
	pdf.SetFont("Helvetica", "", 7)
	pdf.CellFormat(46, 4, "Subtotal:", "", 0, "R", false, 0, "")
	pdf.CellFormat(24, 4, formatMoneyKES(sale.SubtotalCents), "", 1, "R", false, 0, "")

	if sale.DiscountCents > 0 {
		pdf.CellFormat(46, 4, "Discount:", "", 0, "R", false, 0, "")
		pdf.CellFormat(24, 4, "-"+formatMoneyKES(sale.DiscountCents), "", 1, "R", false, 0, "")
	}
	if sale.TaxCents > 0 {
		pdf.CellFormat(46, 4, "Tax (16%):", "", 0, "R", false, 0, "")
		pdf.CellFormat(24, 4, formatMoneyKES(sale.TaxCents), "", 1, "R", false, 0, "")
	}

	pdf.SetFont("Helvetica", "B", 8)
	pdf.CellFormat(46, 5, "Total:", "", 0, "R", false, 0, "")
	pdf.CellFormat(24, 5, formatMoneyKES(sale.TotalCents), "", 1, "R", false, 0, "")
	pdf.SetFont("Helvetica", "", 7)

	// Payments
	for _, p := range sale.Payments {
		ref := ""
		if p.Reference != nil && *p.Reference != "" {
			ref = fmt.Sprintf(" (%s)", *p.Reference)
		}
		pdf.CellFormat(46, 4, fmt.Sprintf("Paid [%s%s]:", p.Method, ref), "", 0, "R", false, 0, "")
		pdf.CellFormat(24, 4, formatMoneyKES(p.AmountCents), "", 1, "R", false, 0, "")
	}

	if sale.ChangeCents != nil && *sale.ChangeCents > 0 {
		pdf.CellFormat(46, 4, "Change:", "", 0, "R", false, 0, "")
		pdf.CellFormat(24, 4, formatMoneyKES(*sale.ChangeCents), "", 1, "R", false, 0, "")
	}
	pdf.Ln(4)

	// Footer
	pdf.SetFont("Helvetica", "I", 7)
	pdf.CellFormat(width-10, 3, receiptFooter, "", 1, "C", false, 0, "")
	pdf.CellFormat(width-10, 3, "Powered by Hagon POS", "", 1, "C", false, 0, "")

	var buf bytes.Buffer
	err := pdf.Output(&buf)
	if err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// GenerateInvoicePDF creates a paginated A4 tax invoice without truncating item names.
func GenerateInvoicePDF(sale models.Sale) ([]byte, error) {
	const (
		pageMargin   = 14.0
		tableWidth   = 182.0
		itemNumberW  = 9.0
		descriptionW = 77.0
		quantityW    = 22.0
		unitPriceW   = 35.0
		lineTotalW   = 39.0
		lineHeight   = 4.5
	)

	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(pageMargin, pageMargin, pageMargin)
	pdf.SetAutoPageBreak(true, pageMargin)
	pdf.AddPage()
	_, pageHeight := pdf.GetPageSize()

	pdf.SetFillColor(165, 35, 51)
	pdf.Rect(pageMargin, pageMargin, tableWidth, 25, "F")
	pdf.SetTextColor(255, 255, 255)
	pdf.SetFont("Helvetica", "B", 15)
	pdf.SetXY(pageMargin+6, pageMargin+4)
	pdf.CellFormat(105, 8, "HAGON ENTERPRISES LTD", "", 0, "L", false, 0, "")
	pdf.SetFont("Helvetica", "B", 12)
	pdf.SetXY(pageMargin+116, pageMargin+3)
	pdf.CellFormat(60, 7, "TAX INVOICE", "", 0, "R", false, 0, "")
	pdf.SetFont("Helvetica", "", 9)
	pdf.SetXY(pageMargin+116, pageMargin+11)
	pdf.CellFormat(60, 6, "#"+sale.ReceiptNo, "", 0, "R", false, 0, "")

	pdf.SetTextColor(71, 85, 105)
	pdf.SetFont("Helvetica", "", 8)
	pdf.SetXY(pageMargin, pageMargin+29)
	pdf.MultiCell(tableWidth, 4.5, "P.O. Box 41200 - 00100, Nairobi, Kenya\nPIN: P051283921Z  |  VAT Registration #01293\naccounts@hagon.co.ke  |  +254 700 000 111", "", "L", false)
	pdf.Ln(4)

	detailsY := pdf.GetY()
	pdf.SetFont("Helvetica", "B", 9)
	pdf.SetTextColor(143, 29, 44)
	pdf.SetXY(pageMargin, detailsY)
	pdf.CellFormat(86, 6, "BILLED TO", "", 0, "L", false, 0, "")
	pdf.SetXY(pageMargin+96, detailsY)
	pdf.CellFormat(86, 6, "SALE DETAILS", "", 1, "L", false, 0, "")

	pdf.SetFont("Helvetica", "", 9)
	pdf.SetTextColor(51, 65, 85)
	customerName := sale.CustomerName
	if customerName == "" {
		customerName = "Walk-in Retail Customer"
	}
	customerDetails := customerName
	if sale.CustomerPhone != "" {
		customerDetails += "\nTel: " + sale.CustomerPhone
	}
	pdf.SetXY(pageMargin, detailsY+7)
	pdf.MultiCell(86, 4.5, customerDetails, "", "L", false)
	customerEndY := pdf.GetY()

	storeName := sale.StoreName
	if storeName == "" {
		storeName = "Main Store"
	}
	saleDetails := fmt.Sprintf(
		"Date: %s\nBranch: %s\nCashier: %s\nPayment: %s\nStatus: %s",
		sale.CreatedAt.Format("2006-01-02 15:04"),
		storeName,
		sale.CashierName,
		sale.PaymentMethod,
		sale.Status,
	)
	pdf.SetXY(pageMargin+96, detailsY+7)
	pdf.MultiCell(86, 4.5, saleDetails, "", "L", false)
	detailsEndY := pdf.GetY()
	pdf.SetY(customerEndY)
	if detailsEndY > customerEndY {
		pdf.SetY(detailsEndY)
	}
	pdf.Ln(6)

	tableX := pageMargin
	drawTableHeader := func() {
		y := pdf.GetY()
		pdf.SetFillColor(165, 35, 51)
		pdf.Rect(tableX, y, tableWidth, 8, "F")
		pdf.SetTextColor(255, 255, 255)
		pdf.SetFont("Helvetica", "B", 8)
		pdf.SetXY(tableX, y)
		pdf.CellFormat(itemNumberW, 8, "#", "", 0, "C", false, 0, "")
		pdf.CellFormat(descriptionW, 8, "Description", "", 0, "L", false, 0, "")
		pdf.CellFormat(quantityW, 8, "Qty", "", 0, "C", false, 0, "")
		pdf.CellFormat(unitPriceW, 8, "Unit Price", "", 0, "R", false, 0, "")
		pdf.CellFormat(lineTotalW, 8, "Total", "", 1, "R", false, 0, "")
		pdf.SetTextColor(40, 40, 40)
		pdf.SetFont("Helvetica", "", 8)
	}
	drawTableHeader()

	for index, item := range sale.Items {
		unit := item.Unit
		if unit == "" {
			unit = "pcs"
		}
		description := fmt.Sprintf("%s (unit: %s)", item.ProductName, unit)
		lines := pdf.SplitText(description, descriptionW-2)
		rowHeight := float64(len(lines))*lineHeight + 2
		if pdf.GetY()+rowHeight > pageHeight-pageMargin {
			pdf.AddPage()
			drawTableHeader()
		}

		y := pdf.GetY()
		if index%2 == 1 {
			pdf.SetFillColor(255, 247, 248)
			pdf.Rect(tableX, y, tableWidth, rowHeight, "F")
		}
		pdf.SetDrawColor(234, 220, 222)
		pdf.Line(tableX, y+rowHeight, tableX+tableWidth, y+rowHeight)
		pdf.SetXY(tableX, y)
		pdf.CellFormat(itemNumberW, rowHeight, strconv.Itoa(index+1), "", 0, "C", false, 0, "")
		pdf.SetXY(tableX+itemNumberW, y+1)
		pdf.MultiCell(descriptionW, lineHeight, description, "", "L", false)
		pdf.SetXY(tableX+itemNumberW+descriptionW, y)
		pdf.CellFormat(quantityW, rowHeight, strconv.Itoa(item.Quantity), "", 0, "C", false, 0, "")
		pdf.CellFormat(unitPriceW, rowHeight, formatMoneyKES(item.UnitPriceCents), "", 0, "R", false, 0, "")
		pdf.CellFormat(lineTotalW, rowHeight, formatMoneyKES(item.LineTotalCents), "", 1, "R", false, 0, "")
		pdf.SetY(y + rowHeight)
	}

	summaryX := pageMargin + tableWidth - 78
	writeSummaryLine := func(label, value string, emphasized bool) {
		pdf.SetFont("Helvetica", "", 8)
		if emphasized {
			pdf.SetFont("Helvetica", "B", 10)
			pdf.SetTextColor(165, 35, 51)
		} else {
			pdf.SetTextColor(71, 85, 105)
		}
		labelLines := pdf.SplitText(label, 45)
		rowHeight := float64(len(labelLines)) * 4.5
		if rowHeight < 5 {
			rowHeight = 5
		}
		if pdf.GetY()+rowHeight > pageHeight-pageMargin {
			pdf.AddPage()
		}
		y := pdf.GetY()
		pdf.SetXY(summaryX, y)
		pdf.MultiCell(45, 4.5, label, "", "R", false)
		pdf.SetXY(summaryX+45, y)
		pdf.CellFormat(33, rowHeight, value, "", 1, "R", false, 0, "")
		pdf.SetY(y + rowHeight)
	}

	pdf.Ln(3)
	writeSummaryLine("Subtotal", formatMoneyKES(sale.SubtotalCents), false)
	if sale.DiscountCents > 0 {
		writeSummaryLine("Discount", "-"+formatMoneyKES(sale.DiscountCents), false)
	}
	if sale.TaxCents > 0 {
		writeSummaryLine("VAT (16% included)", formatMoneyKES(sale.TaxCents), false)
	}
	pdf.SetDrawColor(165, 35, 51)
	pdf.Line(summaryX, pdf.GetY()+1, pageMargin+tableWidth, pdf.GetY()+1)
	pdf.Ln(3)
	writeSummaryLine("Grand total", formatMoneyKES(sale.TotalCents), true)

	payments := sale.Payments
	if len(payments) == 0 {
		payments = []models.Payment{{Method: sale.PaymentMethod, AmountCents: sale.TotalCents}}
	}
	pdf.Ln(4)
	pdf.SetFont("Helvetica", "B", 9)
	pdf.SetTextColor(143, 29, 44)
	pdf.CellFormat(tableWidth, 6, "PAYMENT DETAILS", "", 1, "L", false, 0, "")
	for _, payment := range payments {
		label := payment.Method
		if payment.Reference != nil && *payment.Reference != "" {
			label += " - Ref " + *payment.Reference
		}
		writeSummaryLine(label, formatMoneyKES(payment.AmountCents), false)
	}
	if sale.AmountTenderedCents != nil {
		writeSummaryLine("Amount tendered", formatMoneyKES(*sale.AmountTenderedCents), false)
	}
	if sale.ChangeCents != nil {
		writeSummaryLine("Change", formatMoneyKES(*sale.ChangeCents), false)
	}
	if sale.Notes != "" {
		pdf.Ln(4)
		pdf.SetFont("Helvetica", "B", 8)
		pdf.SetTextColor(143, 29, 44)
		pdf.CellFormat(tableWidth, 5, "NOTES", "", 1, "L", false, 0, "")
		pdf.SetFont("Helvetica", "", 8)
		pdf.SetTextColor(71, 85, 105)
		pdf.MultiCell(tableWidth, 4.5, sale.Notes, "", "L", false)
	}

	pdf.Ln(8)
	pdf.SetDrawColor(234, 220, 222)
	pdf.Line(pageMargin, pdf.GetY(), pageMargin+tableWidth, pdf.GetY())
	pdf.Ln(3)
	pdf.SetFont("Helvetica", "B", 8)
	pdf.SetTextColor(143, 29, 44)
	pdf.CellFormat(tableWidth, 5, "Thank you for your business.", "", 1, "C", false, 0, "")

	var buf bytes.Buffer
	if err := pdf.Output(&buf); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// GenerateLPOPDF generates a professional A4 LPO document with Navy header styling
func GenerateLPOPDF(lpo models.LocalPurchaseOrder, supplier models.Supplier, creatorName string) ([]byte, error) {
	pdf := gofpdf.New("P", "mm", "A4", "")
	pdf.SetMargins(15, 15, 15)
	pdf.AddPage()

	// Navy Blue header block (15mm x 180mm)
	pdf.SetFillColor(15, 23, 42) // Slate 900
	pdf.Rect(15, 15, 180, 20, "F")

	pdf.SetTextColor(255, 255, 255)
	pdf.SetFont("Helvetica", "B", 14)
	pdf.SetXY(20, 20)
	pdf.CellFormat(100, 10, "LOCAL PURCHASE ORDER", "", 0, "L", false, 0, "")

	pdf.SetFont("Helvetica", "", 10)
	pdf.SetXY(140, 20)
	pdf.CellFormat(50, 10, fmt.Sprintf("No: %s", lpo.LPONumber), "", 1, "R", false, 0, "")

	pdf.SetTextColor(15, 23, 42) // Reset text color to dark slate
	pdf.Ln(10)

	// Two-column Layout: Supplier details vs Order Metadata
	//y1 := pdf.GetY()
	pdf.SetFont("Helvetica", "B", 10)
	pdf.Cell(90, 5, "SUPPLIER DETAILS")
	pdf.Cell(90, 5, "ORDER INFORMATION")
	pdf.Ln(6)

	pdf.SetFont("Helvetica", "", 9)
	y2 := pdf.GetY()

	// Column 1: Supplier
	pdf.SetXY(15, y2)
	pdf.MultiCell(85, 4.5, fmt.Sprintf("%s\nContact: %s\nPayment Terms: %s\nEst. Lead Time: %d days",
		supplier.Name, supplier.Contact, supplier.PaymentTerms, supplier.LeadTimeDays), "", "L", false)

	// Column 2: Order Info
	pdf.SetXY(105, y2)
	pdf.MultiCell(90, 4.5, fmt.Sprintf("Date Ordered: %s\nExpected Date: %s\nCreated By: %s\nStatus: %s",
		lpo.CreatedAt.Format("2006-01-02"),
		lpo.ExpectedDate.Format("2006-01-02"),
		creatorName,
		lpo.Status), "", "L", false)

	pdf.SetY(y2 + 25)
	pdf.Ln(5)

	// Item table headers
	pdf.SetFillColor(241, 245, 249) // Gray 100
	pdf.SetFont("Helvetica", "B", 9)
	pdf.CellFormat(10, 8, "#", "1", 0, "C", true, 0, "")
	pdf.CellFormat(80, 8, "Product Description", "1", 0, "L", true, 0, "")
	pdf.CellFormat(25, 8, "Unit Cost", "1", 0, "R", true, 0, "")
	pdf.CellFormat(25, 8, "Qty Ordered", "1", 0, "C", true, 0, "")
	pdf.CellFormat(40, 8, "Total Amount", "1", 1, "R", true, 0, "")

	pdf.SetFont("Helvetica", "", 9)
	for i, item := range lpo.Items {
		fill := i%2 == 1
		pdf.SetFillColor(248, 250, 252) // Gray 50

		name := item.ProductName
		if len(name) > 42 {
			name = name[:39] + "..."
		}

		pdf.CellFormat(10, 8, strconv.Itoa(i+1), "1", 0, "C", fill, 0, "")
		pdf.CellFormat(80, 8, name, "1", 0, "L", fill, 0, "")
		pdf.CellFormat(25, 8, formatMoneyKES(item.UnitCost), "1", 0, "R", fill, 0, "")
		pdf.CellFormat(25, 8, strconv.Itoa(item.QuantityOrdered), "1", 0, "C", fill, 0, "")
		pdf.CellFormat(40, 8, formatMoneyKES(item.LineTotal), "1", 1, "R", fill, 0, "")
	}

	pdf.SetFont("Helvetica", "B", 10)
	pdf.CellFormat(140, 8, "Total Cost (Inclusive of Taxes):", "1", 0, "R", false, 0, "")
	pdf.CellFormat(40, 8, formatMoneyKES(lpo.TotalAmount), "1", 1, "R", false, 0, "")

	pdf.Ln(20)

	// Signature Line
	pdf.Line(15, pdf.GetY(), 75, pdf.GetY())
	pdf.Line(120, pdf.GetY(), 180, pdf.GetY())
	pdf.Ln(2)

	pdf.SetFont("Helvetica", "I", 8)
	pdf.CellFormat(60, 4, "Prepared By & Date", "", 0, "C", false, 0, "")
	pdf.SetXY(120, pdf.GetY())
	pdf.CellFormat(60, 4, "Authorised Signature & Stamp", "", 1, "C", false, 0, "")

	var buf bytes.Buffer
	err := pdf.Output(&buf)
	if err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}
