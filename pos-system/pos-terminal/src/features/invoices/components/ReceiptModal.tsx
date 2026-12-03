import React, { useState } from "react";
import { Sale } from "@/types";
import { formatMoney } from "@/hooks/money";
import { api } from "@/api/client";
import { Printer, Download, X, FileText, CheckCircle2 } from "lucide-react";

interface Props {
  sale: Sale;
  onClose: () => void;
  onNewSale?: () => void;
}

export default function ReceiptModal({ sale, onClose, onNewSale }: Props) {
  const [format, setFormat] = useState<"thermal" | "a4">("thermal");
  const [pdfError, setPdfError] = useState<string | null>(null);
  const mpesaReceipt = sale.payments?.find((payment) => payment.method === "mpesa")?.reference;
  const salePayments = sale.payments?.length
    ? sale.payments
    : [{ method: sale.payment_method, amount_cents: sale.total_cents, reference: undefined }];

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadPdf = async () => {
    setPdfError(null);
    try {
      const response = await api.get(`/sales/${sale.id}/pdf`, {
        params: format === "a4" ? { format: "a4" } : undefined,
        responseType: "blob",
      });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${sale.receipt_no}-${format}.pdf`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setPdfError("Could not download the receipt PDF. Check the API connection and try again.");
    }
  };

  return (
    <div className="modal-overlay receipt-print-overlay">
      <div style={styles.modalBox} className="receipt-print-modal">
        {/* Modal Top Actions Header (hidden during print) */}
        <div style={styles.modalHeader} className="no-print">
          <div style={styles.headerLeft}>
            <div style={styles.badgeSuccess}>
              <CheckCircle2 size={16} color="#10b981" />
              <span>Sale Complete</span>
            </div>
            <div style={styles.receiptTitle}>Invoice #{sale.receipt_no}</div>
          </div>

          <div style={styles.headerRight}>
            {/* Format toggle: Thermal vs A4 */}
            <div style={styles.formatToggle}>
              <button
                style={{
                  ...styles.formatBtn,
                  ...(format === "thermal" ? styles.formatBtnActive : {}),
                }}
                onClick={() => setFormat("thermal")}
              >
                80mm Thermal
              </button>
              <button
                style={{
                  ...styles.formatBtn,
                  ...(format === "a4" ? styles.formatBtnActive : {}),
                }}
                onClick={() => setFormat("a4")}
              >
                A4 Tax Invoice
              </button>
            </div>

            <button style={styles.closeBtn} onClick={onClose}>
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Receipt Body */}
        <div style={styles.paperWrap} className="receipt-print-paper">
          {format === "thermal" ? (
            /* THERMAL 80MM RECEIPT VIEW */
            <div style={styles.thermalReceipt} className="receipt-thermal-container">
              <div style={styles.thermalCenter}>
                <div style={styles.storeName}>HAGON POINT OF SALE</div>
                <div style={styles.storeSub}>{sale.store_name || "Store"}</div>
                <div style={styles.storeSub}>P.O. Box 41200 - 00100, Nairobi</div>
                <div style={styles.storeSub}>PIN: P051283921Z • VAT Reg #01293</div>
                <div style={styles.storeSub}>Tel: +254 700 000 111</div>
              </div>

              <div style={styles.dashedDivider} />

              <div style={styles.receiptMetaRow}>
                <span>RECEIPT:</span>
                <strong>{sale.receipt_no}</strong>
              </div>
              <div style={styles.receiptMetaRow}>
                <span>DATE:</span>
                <span>{new Date(sale.created_at).toLocaleString()}</span>
              </div>
              <div style={styles.receiptMetaRow}>
                <span>CASHIER:</span>
                <span>{sale.cashier_name || "Manager/Cashier"}</span>
              </div>
              {sale.customer_name && (
                <div style={styles.receiptMetaRow}>
                  <span>CUSTOMER:</span>
                  <span>{sale.customer_name}</span>
                </div>
              )}

              <div style={styles.dashedDivider} />

              {/* Items Table */}
              <table style={styles.thermalTable}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left" }}>ITEM</th>
                    <th style={{ textAlign: "center" }}>QTY</th>
                    <th style={{ textAlign: "right" }}>PRICE</th>
                    <th style={{ textAlign: "right" }}>TOTAL</th>
                  </tr>
                </thead>
                <tbody>
                  {(sale.items || []).map((it, idx) => (
                    <tr key={idx}>
                      <td style={{ textAlign: "left", maxWidth: 120 }}>{it.product_name}</td>
                      <td style={{ textAlign: "center" }}>{it.quantity} {it.unit || "pcs"}</td>
                      <td style={{ textAlign: "right" }}>{formatMoney(it.unit_price_cents)}</td>
                      <td style={{ textAlign: "right" }}>{formatMoney(it.line_total_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={styles.dashedDivider} />

              <div style={styles.summaryLine}>
                <span>SUBTOTAL:</span>
                <span>{formatMoney(sale.subtotal_cents)}</span>
              </div>
              {sale.discount_cents > 0 && (
                <div style={styles.summaryLine}>
                  <span>DISCOUNT:</span>
                  <span>-{formatMoney(sale.discount_cents)}</span>
                </div>
              )}
              <div style={styles.summaryLine}>
                <span>VAT (16% INCL):</span>
                <span>{formatMoney(sale.tax_cents)}</span>
              </div>
              <div style={{ ...styles.summaryLine, fontSize: 14, fontWeight: 700, margin: "6px 0" }}>
                <span>TOTAL DUE:</span>
                <span>{formatMoney(sale.total_cents)}</span>
              </div>

              <div style={styles.dashedDivider} />

              <div style={styles.summaryLine}>
                <span style={{ textTransform: "uppercase" }}>PAYMENT ({sale.payment_method}):</span>
                <span>{formatMoney(sale.total_cents)}</span>
              </div>
              {mpesaReceipt && (
                <div style={styles.receiptMetaRow}>
                  <span>M-PESA REF:</span>
                  <strong>{mpesaReceipt}</strong>
                </div>
              )}
              {sale.amount_tendered_cents !== undefined && (
                <>
                  <div style={styles.summaryLine}>
                    <span>TENDERED:</span>
                    <span>{formatMoney(sale.amount_tendered_cents)}</span>
                  </div>
                  <div style={styles.summaryLine}>
                    <span>CHANGE:</span>
                    <span>{formatMoney(sale.change_cents || 0)}</span>
                  </div>
                </>
              )}

              <div style={styles.dashedDivider} />

              <div style={styles.thermalFooter}>
                <div>THANK YOU FOR SHOPPING WITH US!</div>
                <div>Goods once sold can be returned within 7 days with valid receipt.</div>
                <div style={styles.barcodeSim}>* {sale.receipt_no} *</div>
                <div style={{ fontSize: 9 }}>Powered by Hagon POS System</div>
              </div>
            </div>
          ) : (
            /* FORMAL A4 TAX INVOICE VIEW */
            <div style={styles.a4Invoice} className="invoice-a4-container">
              <div style={styles.a4Accent} />
              <div style={styles.a4Header}>
                <div>
                  <h2 style={{ fontSize: 24, color: "#8f1d2c", margin: 0 }}>HAGON ENTERPRISES LTD</h2>
                  <div style={{ color: "#475569", fontSize: 13, marginTop: 4 }}>
                    Headquarters: Nairobi CBD, Kenya<br />
                    PIN: P051283921Z • VAT Registration #01293<br />
                    Email: accounts@hagon.co.ke • Tel: +254 700 000 111
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontSize: 20, fontWeight: 800, color: "#1e293b" }}>TAX INVOICE</div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#a52333", marginTop: 4 }}>
                    #{sale.receipt_no}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b", marginTop: 4 }}>
                    Date: {new Date(sale.created_at).toLocaleString()}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748b" }}>
                    Status: <strong style={{ color: "#16a34a", textTransform: "uppercase" }}>{sale.status}</strong>
                  </div>
                </div>
              </div>

              <hr style={{ border: "none", borderTop: "1px solid #eadcde", margin: "20px 0" }} />

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20, marginBottom: 20 }}>
                <div style={{ background: "#f8fafc", padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Billed To</div>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "#0f172a", marginTop: 4 }}>
                    {sale.customer_name || "Walk-in Retail Customer"}
                  </div>
                  {sale.customer_phone && <div style={{ fontSize: 13, color: "#475569" }}>Tel: {sale.customer_phone}</div>}
                </div>
                <div style={{ background: "#f8fafc", padding: 12, borderRadius: 8 }}>
                  <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Transaction Details</div>
                  <div style={{ fontSize: 13, color: "#0f172a", marginTop: 4 }}>Store Branch: {sale.store_name || "Main Store"}</div>
                  <div style={{ fontSize: 13, color: "#475569" }}>Cashier: {sale.cashier_name || "Cashier"}</div>
                  <div style={{ fontSize: 13, color: "#475569", textTransform: "capitalize" }}>Payment: {sale.payment_method}</div>
                </div>
              </div>

              <table className="invoice-a4-items" style={{ width: "100%", borderCollapse: "collapse", marginBottom: 20 }}>
                <thead>
                  <tr style={{ background: "#a52333", color: "#fff" }}>
                    <th style={{ padding: "8px 12px", textAlign: "left", fontSize: 12 }}>#</th>
                    <th style={{ padding: "8px 12px", textAlign: "left", fontSize: 12 }}>Description</th>
                    <th style={{ padding: "8px 12px", textAlign: "center", fontSize: 12 }}>Qty</th>
                    <th style={{ padding: "8px 12px", textAlign: "right", fontSize: 12 }}>Unit Price</th>
                    <th style={{ padding: "8px 12px", textAlign: "right", fontSize: 12 }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {(sale.items || []).map((it, idx) => (
                    <tr key={idx} className="invoice-a4-row" style={{ borderBottom: "1px solid #eadcde" }}>
                      <td style={{ padding: "10px 12px", fontSize: 13, color: "#64748b" }}>{idx + 1}</td>
                      <td style={{ padding: "10px 12px", fontSize: 13, fontWeight: 600, color: "#0f172a", overflowWrap: "anywhere" }}>{it.product_name}</td>
                      <td style={{ padding: "10px 12px", fontSize: 13, textAlign: "center" }}>{it.quantity} {it.unit || "pcs"}</td>
                      <td style={{ padding: "10px 12px", fontSize: 13, textAlign: "right" }}>{formatMoney(it.unit_price_cents)}</td>
                      <td style={{ padding: "10px 12px", fontSize: 13, textAlign: "right", fontWeight: 600 }}>{formatMoney(it.line_total_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <div style={{ width: 280 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13 }}>
                    <span style={{ color: "#64748b" }}>Subtotal:</span>
                    <span>{formatMoney(sale.subtotal_cents)}</span>
                  </div>
                  {sale.discount_cents > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13, color: "#dc2626" }}>
                      <span>Discount:</span>
                      <span>-{formatMoney(sale.discount_cents)}</span>
                    </div>
                  )}
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", fontSize: 13 }}>
                    <span style={{ color: "#64748b" }}>VAT (16% Incl):</span>
                    <span>{formatMoney(sale.tax_cents)}</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderTop: "2px solid #a52333", marginTop: 6, fontSize: 16, fontWeight: 700 }}>
                    <span>Grand Total:</span>
                    <span style={{ color: "#a52333" }}>{formatMoney(sale.total_cents)}</span>
                  </div>
                </div>
              </div>

              <div style={styles.a4PaymentBlock}>
                <div style={styles.a4SectionLabel}>Payment details</div>
                {salePayments.map((payment, index) => (
                  <div key={`${payment.method}-${index}`} style={styles.a4PaymentLine}>
                    <span style={{ textTransform: "capitalize", overflowWrap: "anywhere" }}>
                      {payment.method}{payment.reference ? ` · Ref ${payment.reference}` : ""}
                    </span>
                    <strong>{formatMoney(payment.amount_cents)}</strong>
                  </div>
                ))}
                {sale.amount_tendered_cents !== undefined && (
                  <>
                    <div style={styles.a4PaymentLine}>
                      <span>Amount tendered</span>
                      <span>{formatMoney(sale.amount_tendered_cents)}</span>
                    </div>
                    <div style={styles.a4PaymentLine}>
                      <span>Change</span>
                      <span>{formatMoney(sale.change_cents || 0)}</span>
                    </div>
                  </>
                )}
              </div>

              {sale.notes && (
                <div style={styles.a4Notes}>
                  <strong>Notes</strong>
                  <div>{sale.notes}</div>
                </div>
              )}

              <div style={styles.a4Footer}>
                Thank you for your business.
              </div>
            </div>
          )}
        </div>

        {/* Modal Bottom Actions (hidden during print) */}
        <div style={styles.modalFooter} className="no-print">
          <div style={styles.actionButtons}>
            <button style={styles.printBtn} onClick={handlePrint} title="Open the system print dialog and choose any printer connected to this POS">
              <Printer size={16} />
              <span>Print {format === "thermal" ? "Thermal (80mm)" : "A4 Invoice"}</span>
            </button>

            <button style={styles.pdfBtn} onClick={handleDownloadPdf}>
              <Download size={16} />
              <span>{format === "a4" ? "Download A4 PDF" : "Download receipt PDF"}</span>
            </button>
          </div>
          <span style={styles.printHint}>Choose any printer installed on this POS in the system print dialog.</span>
          {pdfError && <span role="alert" style={{ color: "#f87171", fontSize: 11 }}>{pdfError}</span>}

          <div style={styles.rightActions}>
            {onNewSale && (
              <button style={styles.newSaleBtn} onClick={onNewSale}>
                <FileText size={16} />
                <span>New Sale</span>
              </button>
            )}
            <button style={styles.doneBtn} onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  modalBox: {
    backgroundColor: "#1a1113",
    border: "1px solid #4a272e",
    borderRadius: 14,
    width: "100%",
    maxWidth: 620,
    maxHeight: "92vh",
    display: "flex",
    flexDirection: "column",
    boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.7)",
    overflow: "hidden",
  },
  modalHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "16px 20px",
    borderBottom: "1px solid #42252b",
    backgroundColor: "#251619",
  },
  headerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  badgeSuccess: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    background: "rgba(16, 185, 129, 0.15)",
    color: "#34d399",
    padding: "4px 8px",
    borderRadius: 6,
    fontSize: 12,
    fontWeight: 600,
  },
  receiptTitle: {
    fontSize: 14,
    fontWeight: 700,
    color: "#f8fafc",
    fontFamily: "'JetBrains Mono', monospace",
  },
  headerRight: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  formatToggle: {
    display: "flex",
    background: "#160e10",
    padding: 3,
    borderRadius: 6,
    border: "1px solid var(--hagon-border)",
  },
  formatBtn: {
    padding: "4px 10px",
    borderRadius: 4,
    background: "transparent",
    color: "#a1a1aa",
    fontSize: 11.5,
    fontWeight: 600,
    border: "none",
    cursor: "pointer",
  },
  formatBtnActive: {
    backgroundColor: "#27272a",
    color: "#fff",
    fontWeight: 700,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    background: "#27272a",
    border: "none",
    color: "#a1a1aa",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    cursor: "pointer",
  },
  paperWrap: {
    flex: 1,
    overflowY: "auto",
    padding: 24,
    backgroundColor: "#211316",
    display: "flex",
    justifyContent: "center",
  },
  thermalReceipt: {
    width: "76mm",
    maxWidth: "100%",
    background: "#ffffff",
    color: "#000000",
    borderRadius: 6,
    padding: "18px 16px",
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 11,
    boxShadow: "0 10px 25px rgba(0,0,0,0.8)",
  },
  thermalCenter: {
    textAlign: "center",
  },
  storeName: {
    fontSize: 14,
    fontWeight: 800,
    letterSpacing: "0.05em",
  },
  storeSub: {
    fontSize: 10,
    color: "#333",
    marginTop: 1,
  },
  dashedDivider: {
    borderTop: "1px dashed #555",
    margin: "10px 0",
  },
  receiptMetaRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 10.5,
    margin: "2px 0",
  },
  thermalTable: {
    width: "100%",
    fontSize: 10.5,
    borderCollapse: "collapse",
    marginTop: 4,
  },
  summaryLine: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 11,
    margin: "2px 0",
  },
  thermalFooter: {
    textAlign: "center",
    fontSize: 10,
    marginTop: 8,
    display: "flex",
    flexDirection: "column",
    gap: 4,
  },
  barcodeSim: {
    fontFamily: "monospace",
    fontSize: 13,
    fontWeight: 700,
    letterSpacing: "0.15em",
    marginTop: 4,
  },
  a4Invoice: {
    width: "100%",
    maxWidth: 760,
    background: "#ffffff",
    color: "#0f172a",
    padding: 36,
    borderRadius: 10,
    boxShadow: "0 12px 30px rgba(0,0,0,0.22)",
  },
  a4Accent: { height: 7, margin: "-36px -36px 26px", borderRadius: "10px 10px 0 0", background: "#a52333" },
  a4Header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 24,
  },
  a4PaymentBlock: { marginTop: 22, padding: "14px 16px", border: "1px solid #eadcde", borderRadius: 7, background: "#fffafb", breakInside: "avoid" },
  a4SectionLabel: { marginBottom: 8, color: "#8f1d2c", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.06em" },
  a4PaymentLine: { display: "flex", justifyContent: "space-between", gap: 18, padding: "3px 0", color: "#334155", fontSize: 12 },
  a4Notes: { marginTop: 14, color: "#475569", fontSize: 12, lineHeight: 1.5, overflowWrap: "anywhere" },
  a4Footer: { marginTop: 24, paddingTop: 12, borderTop: "1px solid #eadcde", color: "#8f1d2c", fontSize: 12, fontWeight: 700, textAlign: "center" },
  modalFooter: {
    display: "flex",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 18px",
    backgroundColor: "#18181b",
    borderTop: "1px solid var(--hagon-border)",
  },
  actionButtons: {
    display: "flex",
    gap: 10,
  },
  printHint: {
    alignSelf: "center",
    color: "#a1a1aa",
    fontSize: 10.5,
  },
  printBtn: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#dc2626",
    color: "#fff",
    border: "1px solid #ef4444",
    padding: "8px 14px",
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 700,
    boxShadow: "0 2px 8px rgba(220, 38, 38, 0.4)",
    cursor: "pointer",
  },
  pdfBtn: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#27272a",
    color: "#f4f4f5",
    border: "1px solid var(--hagon-border-strong)",
    padding: "8px 12px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 600,
    cursor: "pointer",
  },
  rightActions: {
    display: "flex",
    gap: 8,
  },
  newSaleBtn: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    backgroundColor: "#dc2626",
    color: "#fff",
    border: "1px solid #ef4444",
    padding: "8px 14px",
    borderRadius: 6,
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
  },
  doneBtn: {
    backgroundColor: "#27272a",
    color: "#f4f4f5",
    border: "none",
    padding: "8px 14px",
    borderRadius: 6,
    fontSize: 12.5,
    fontWeight: 600,
    cursor: "pointer",
  },
};
