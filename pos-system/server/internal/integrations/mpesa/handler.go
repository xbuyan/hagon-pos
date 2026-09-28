package mpesa

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
	"pos-server/internal/models"
	"pos-server/internal/notifications"
	"pos-server/internal/platform/database"
)

type MpesaHandler struct {
	DB     *db.DB
	Client *http.Client
}

type stkPushRequest struct {
	Phone         string                 `json:"phone" binding:"required"`
	AmountCents   int64                  `json:"amount_cents" binding:"required,gt=0"`
	Items         []models.SaleItemInput `json:"items" binding:"required,min=1"`
	DiscountCents int64                  `json:"discount_cents" binding:"gte=0"`
	TaxCents      int64                  `json:"tax_cents" binding:"gte=0"`
}

type stkPushResponse struct {
	MerchantRequestID   string `json:"MerchantRequestID"`
	CheckoutRequestID   string `json:"CheckoutRequestID"`
	ResponseCode        string `json:"ResponseCode"`
	ResponseDescription string `json:"ResponseDescription"`
	CustomerMessage     string `json:"CustomerMessage"`
}

func (h *MpesaHandler) StartSTKPush(c *gin.Context) {
	userID, exists := c.Get("user_id")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "user not authenticated"})
		return
	}
	userIDStr, ok := userID.(string)
	if !ok || userIDStr == "" {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "invalid user id"})
		return
	}

	var req stkPushRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	if req.AmountCents%100 != 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "M-Pesa STK Push only accepts whole KES amounts"})
		return
	}

	var storeID string
	err := h.DB.QueryRow(c.Request.Context(), `
		SELECT store_id
		FROM users
		WHERE id = ?1 AND store_id IS NOT NULL
	`, userIDStr).Scan(&storeID)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "user is not assigned to a store"})
		return
	}

	var subtotal int64
	for _, item := range req.Items {
		var priceCents int64
		var stockQty int
		var active bool
		err := h.DB.QueryRow(c.Request.Context(), `
			SELECT p.price_cents, p.active, COALESCE(sl.quantity_on_hand, 0)
			FROM products p
			LEFT JOIN stock_levels sl
				ON sl.product_id = p.id AND sl.warehouse_id = ?2
			WHERE p.id = ?1
		`, item.ProductID, storeID).Scan(&priceCents, &active, &stockQty)
		if err != nil {
			c.JSON(http.StatusBadRequest, gin.H{"error": "a product in the cart no longer exists"})
			return
		}
		if !active {
			c.JSON(http.StatusBadRequest, gin.H{"error": "a product in the cart is inactive"})
			return
		}
		if item.Quantity > stockQty {
			c.JSON(http.StatusConflict, gin.H{"error": "stock changed; refresh the cart before requesting payment"})
			return
		}
		subtotal += priceCents * int64(item.Quantity)
	}
	if req.DiscountCents < 0 || req.DiscountCents > subtotal || req.TaxCents < 0 {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid discount or tax amount"})
		return
	}
	expectedAmount := subtotal - req.DiscountCents + req.TaxCents
	if expectedAmount < 0 {
		expectedAmount = 0
	}
	if req.AmountCents != expectedAmount {
		c.JSON(http.StatusConflict, gin.H{"error": "cart prices changed; refresh the cart before requesting payment"})
		return
	}

	phone, err := normalizeMpesaPhone(req.Phone)
	if err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": err.Error()})
		return
	}
	config, err := loadMpesaConfig()
	if err != nil {
		c.JSON(http.StatusServiceUnavailable, gin.H{"error": err.Error()})
		return
	}

	var transactionID string
	err = h.DB.QueryRow(c.Request.Context(), `
		INSERT INTO mpesa_stk_transactions (created_by, phone, amount_cents)
		VALUES (?1, ?2, ?3)
		RETURNING id
	`, userIDStr, phone, req.AmountCents).Scan(&transactionID)
	if err != nil {
		log.Printf("create M-Pesa STK transaction: %v", err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not create M-Pesa payment request"})
		return
	}

	response, err := h.sendSTKPush(c.Request.Context(), config, phone, req.AmountCents/100)
	if err != nil {
		_, updateErr := h.DB.Exec(c.Request.Context(), `
			UPDATE mpesa_stk_transactions
			SET status = 'failed', result_description = ?2, updated_at = CURRENT_TIMESTAMP
			WHERE id = ?1
		`, transactionID, err.Error())
		if updateErr != nil {
			log.Printf("mark failed M-Pesa STK transaction %s: %v", transactionID, updateErr)
		}
		if notifyErr := notifications.NotifyUser(c.Request.Context(), h.DB, userIDStr,
			notifications.FailedPayment, "M-Pesa payment failed",
			"The M-Pesa payment prompt could not be started. Please retry or choose another payment method.", "/invoices"); notifyErr != nil {
			log.Printf("notify failed M-Pesa payment %s: %v", transactionID, notifyErr)
		}
		log.Printf("send M-Pesa STK push: %v", err)
		c.JSON(http.StatusBadGateway, gin.H{"error": "M-Pesa could not start the payment prompt"})
		return
	}

	_, err = h.DB.Exec(c.Request.Context(), `
		UPDATE mpesa_stk_transactions
		SET merchant_request_id = ?2, checkout_request_id = ?3, updated_at = CURRENT_TIMESTAMP
		WHERE id = ?1
	`, transactionID, response.MerchantRequestID, response.CheckoutRequestID)
	if err != nil {
		log.Printf("save M-Pesa STK request IDs for %s: %v", transactionID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "payment prompt was sent but its status could not be saved"})
		return
	}

	c.JSON(http.StatusAccepted, gin.H{
		"transaction_id": transactionID,
		"status":         "pending",
		"message":        response.CustomerMessage,
	})
}

func (h *MpesaHandler) STKStatus(c *gin.Context) {
	userID, exists := c.Get("user_id")
	if !exists {
		c.JSON(http.StatusUnauthorized, gin.H{"error": "user not authenticated"})
		return
	}

	var status, resultDescription, receipt string
	err := h.DB.QueryRow(c.Request.Context(), `
		SELECT status, COALESCE(result_description, ''), COALESCE(mpesa_receipt, '')
		FROM mpesa_stk_transactions
		WHERE id = ?1 AND created_by = ?2
	`, c.Param("id"), userID).Scan(&status, &resultDescription, &receipt)
	if err != nil {
		c.JSON(http.StatusNotFound, gin.H{"error": "M-Pesa transaction not found"})
		return
	}

	c.JSON(http.StatusOK, gin.H{
		"status":             status,
		"result_description": resultDescription,
		"receipt_number":     receipt,
	})
}

type stkCallbackEnvelope struct {
	Body struct {
		Callback struct {
			CheckoutRequestID string `json:"CheckoutRequestID"`
			ResultCode        int64  `json:"ResultCode"`
			ResultDescription string `json:"ResultDesc"`
			Metadata          struct {
				Items []struct {
					Name  string          `json:"Name"`
					Value json.RawMessage `json:"Value"`
				} `json:"Item"`
			} `json:"CallbackMetadata"`
		} `json:"stkCallback"`
	} `json:"Body"`
}

func (h *MpesaHandler) STKCallback(c *gin.Context) {
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 1<<20)
	var envelope stkCallbackEnvelope
	if err := c.ShouldBindJSON(&envelope); err != nil {
		c.JSON(http.StatusBadRequest, gin.H{"error": "invalid M-Pesa callback"})
		return
	}
	callback := envelope.Body.Callback
	if callback.CheckoutRequestID == "" {
		c.JSON(http.StatusBadRequest, gin.H{"error": "missing checkout request id"})
		return
	}

	var amountCents int64
	var receipt string
	for _, item := range callback.Metadata.Items {
		switch item.Name {
		case "Amount":
			var amount float64
			if err := json.Unmarshal(item.Value, &amount); err == nil {
				amountCents = int64(amount * 100)
			}
		case "MpesaReceiptNumber":
			_ = json.Unmarshal(item.Value, &receipt)
		}
	}

	status := "failed"
	if callback.ResultCode == 0 {
		status = "completed"
		if amountCents <= 0 || receipt == "" {
			status = "failed"
			callback.ResultDescription = "Successful M-Pesa callback was missing the payment amount or receipt number"
		}
	}

	ctx := c.Request.Context()
	result, err := h.DB.Exec(ctx, `
		UPDATE mpesa_stk_transactions
		SET status = CASE
				WHEN ?2 = 'completed' AND amount_cents = ?3 THEN 'completed'
				ELSE 'failed'
			END,
			result_description = CASE
				WHEN ?2 = 'completed' AND amount_cents <> ?3 THEN 'M-Pesa callback amount did not match the requested amount'
				ELSE ?4
			END,
			mpesa_receipt = CASE WHEN ?2 = 'completed' AND amount_cents = ?3 THEN ?5 ELSE NULL END,
			updated_at = CURRENT_TIMESTAMP
		WHERE checkout_request_id = ?1 AND status = 'pending'
	`, callback.CheckoutRequestID, status, amountCents, callback.ResultDescription, receipt)
	if err != nil {
		log.Printf("save M-Pesa callback %s: %v", callback.CheckoutRequestID, err)
		c.JSON(http.StatusInternalServerError, gin.H{"error": "could not save payment result"})
		return
	}
	if result.RowsAffected() == 0 {
		log.Printf("ignored unknown or already processed M-Pesa callback: %s", callback.CheckoutRequestID)
	} else {
		var creatorID, finalStatus, finalDescription string
		if err := h.DB.QueryRow(ctx, `
			SELECT created_by, status, COALESCE(result_description, '') FROM mpesa_stk_transactions
			WHERE checkout_request_id = ?1`, callback.CheckoutRequestID).Scan(&creatorID, &finalStatus, &finalDescription); err != nil {
			log.Printf("load M-Pesa callback notification recipient %s: %v", callback.CheckoutRequestID, err)
		} else {
			category := notifications.Payment
			title := "M-Pesa payment completed"
			message := "The M-Pesa payment was confirmed."
			if finalStatus != "completed" {
				category = notifications.FailedPayment
				title = "M-Pesa payment failed"
				message = finalDescription
				if message == "" {
					message = "The M-Pesa payment was not completed."
				}
			}
			if err := notifications.NotifyUser(ctx, h.DB, creatorID, category, title, message, "/invoices"); err != nil {
				log.Printf("notify M-Pesa result %s: %v", callback.CheckoutRequestID, err)
			}
		}
	}
	c.JSON(http.StatusOK, gin.H{"ResultCode": 0, "ResultDesc": "Accepted"})
}

type mpesaConfig struct {
	ConsumerKey    string
	ConsumerSecret string
	ShortCode      string
	PassKey        string
	CallbackURL    string
	BaseURL        string
}

func loadMpesaConfig() (mpesaConfig, error) {
	config := mpesaConfig{
		ConsumerKey:    strings.TrimSpace(os.Getenv("MPESA_CONSUMER_KEY")),
		ConsumerSecret: strings.TrimSpace(os.Getenv("MPESA_CONSUMER_SECRET")),
		ShortCode:      strings.TrimSpace(os.Getenv("MPESA_SHORTCODE")),
		PassKey:        strings.TrimSpace(os.Getenv("MPESA_PASSKEY")),
		CallbackURL:    strings.TrimSpace(os.Getenv("MPESA_CALLBACK_URL")),
	}

	switch strings.ToLower(strings.TrimSpace(os.Getenv("MPESA_ENV"))) {
	case "", "sandbox":
		config.BaseURL = "https://sandbox.safaricom.co.ke"
	case "production":
		config.BaseURL = "https://api.safaricom.co.ke"
	default:
		return config, fmt.Errorf("MPESA_ENV must be sandbox or production")
	}
	if config.ConsumerKey == "" || config.ConsumerSecret == "" ||
		config.ShortCode == "" || config.PassKey == "" || config.CallbackURL == "" {
		return config, fmt.Errorf("M-Pesa STK Push is not configured; set the Daraja credentials and public callback URL in server/.env")
	}
	callbackURL, err := url.ParseRequestURI(config.CallbackURL)
	if err != nil || callbackURL.Scheme != "https" || callbackURL.Host == "" {
		return config, fmt.Errorf("MPESA_CALLBACK_URL must be a publicly reachable HTTPS URL")
	}
	return config, nil
}

func normalizeMpesaPhone(value string) (string, error) {
	phone := strings.NewReplacer(" ", "", "-", "", "+", "").Replace(strings.TrimSpace(value))
	if strings.HasPrefix(phone, "0") && len(phone) == 10 {
		phone = "254" + phone[1:]
	}
	if len(phone) != 12 || !strings.HasPrefix(phone, "254") {
		return "", fmt.Errorf("enter a valid Kenyan M-Pesa phone number")
	}
	for _, digit := range phone {
		if digit < '0' || digit > '9' {
			return "", fmt.Errorf("enter a valid Kenyan M-Pesa phone number")
		}
	}
	return phone, nil
}

func (h *MpesaHandler) sendSTKPush(ctx context.Context, config mpesaConfig, phone string, amount int64) (stkPushResponse, error) {
	client := h.Client
	if client == nil {
		client = &http.Client{Timeout: 20 * time.Second}
	}

	tokenRequest, err := http.NewRequestWithContext(ctx, http.MethodGet,
		config.BaseURL+"/oauth/v1/generate?grant_type=client_credentials", nil)
	if err != nil {
		return stkPushResponse{}, err
	}
	tokenRequest.SetBasicAuth(config.ConsumerKey, config.ConsumerSecret)
	tokenResponse, err := client.Do(tokenRequest)
	if err != nil {
		return stkPushResponse{}, err
	}
	defer tokenResponse.Body.Close()
	var tokenPayload struct {
		AccessToken string `json:"access_token"`
	}
	if tokenResponse.StatusCode < 200 || tokenResponse.StatusCode >= 300 {
		body, _ := io.ReadAll(io.LimitReader(tokenResponse.Body, 4096))
		return stkPushResponse{}, fmt.Errorf("Daraja token endpoint returned %s: %s", tokenResponse.Status, strings.TrimSpace(string(body)))
	}
	if err := json.NewDecoder(tokenResponse.Body).Decode(&tokenPayload); err != nil || tokenPayload.AccessToken == "" {
		return stkPushResponse{}, fmt.Errorf("Daraja returned an invalid access token")
	}

	timestamp := time.Now().In(time.FixedZone("EAT", 3*60*60)).Format("20060102150405")
	password := base64.StdEncoding.EncodeToString([]byte(config.ShortCode + config.PassKey + timestamp))
	payload := map[string]any{
		"BusinessShortCode": config.ShortCode,
		"Password":          password,
		"Timestamp":         timestamp,
		"TransactionType":   "CustomerPayBillOnline",
		"Amount":            amount,
		"PartyA":            phone,
		"PartyB":            config.ShortCode,
		"PhoneNumber":       phone,
		"CallBackURL":       config.CallbackURL,
		"AccountReference":  "Hagon POS",
		"TransactionDesc":   "POS payment",
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return stkPushResponse{}, err
	}
	pushRequest, err := http.NewRequestWithContext(ctx, http.MethodPost,
		config.BaseURL+"/mpesa/stkpush/v1/processrequest", strings.NewReader(string(body)))
	if err != nil {
		return stkPushResponse{}, err
	}
	pushRequest.Header.Set("Authorization", "Bearer "+tokenPayload.AccessToken)
	pushRequest.Header.Set("Content-Type", "application/json")
	pushResponse, err := client.Do(pushRequest)
	if err != nil {
		return stkPushResponse{}, err
	}
	defer pushResponse.Body.Close()
	if pushResponse.StatusCode < 200 || pushResponse.StatusCode >= 300 {
		responseBody, _ := io.ReadAll(io.LimitReader(pushResponse.Body, 4096))
		return stkPushResponse{}, fmt.Errorf("Daraja STK endpoint returned %s: %s", pushResponse.Status, strings.TrimSpace(string(responseBody)))
	}
	var response stkPushResponse
	if err := json.NewDecoder(pushResponse.Body).Decode(&response); err != nil {
		return stkPushResponse{}, err
	}
	if response.ResponseCode != "0" || response.CheckoutRequestID == "" {
		return stkPushResponse{}, fmt.Errorf("Daraja rejected the STK request: %s", response.ResponseDescription)
	}
	return response, nil
}
