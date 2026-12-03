import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import {
  AlertCircle, ArrowDownRight, ArrowRight, Boxes, CalendarDays,
  CircleDollarSign, ClipboardList, Package, Plus, RefreshCw, ReceiptText,
  ShoppingBag, ShoppingCart, Truck, Wallet,
} from "lucide-react";
import { Product, Sale } from "@/types";
import { DataService } from "@/api/dataService";
import { formatMoney } from "@/hooks/money";
import { useAuthStore } from "@/store/authStore";
import { useSystemStatus } from "@/hooks/useSystemStatus";
import ReceiptModal from "@/features/invoices/components/ReceiptModal";

const currencyCompact = (cents: number) => new Intl.NumberFormat("en-KE", {
  notation: "compact", maximumFractionDigits: 1,
}).format(cents / 100);

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-KE", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}

export default function Dashboard() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const { apiOnline } = useSystemStatus();
  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  async function loadDashboard(initial = false) {
    if (initial) setLoading(true); else setRefreshing(true);
    setError(null);
    try {
      const [productRows, saleRows] = await Promise.all([
        DataService.getProducts(true), DataService.getSales(),
      ]);
      setProducts(productRows);
      setSales(saleRows);
    } catch {
      setError("Business data could not be refreshed. Check the connection and retry.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }

  useEffect(() => { void loadDashboard(true); }, []);

  const today = new Date();
  const todaySales = useMemo(() => sales.filter((sale) =>
    new Date(sale.created_at).toDateString() === today.toDateString() && sale.status === "completed",
  ), [sales, today.toDateString()]);
  const revenue = todaySales.reduce((total, sale) => total + sale.total_cents, 0);
  const averageSale = todaySales.length ? Math.round(revenue / todaySales.length) : 0;
  const activeProducts = products.filter((product) => product.active);
  const lowStock = activeProducts.filter((product) => product.stock_qty > 0 && product.stock_qty <= product.reorder_level);
  const outOfStock = activeProducts.filter((product) => product.stock_qty <= 0);
  const stockUnits = activeProducts.reduce((total, product) => total + product.stock_qty, 0);
  const completedSales = sales.filter((sale) => sale.status === "completed");
  const weeklySales = useMemo(() => {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - (6 - index));
      const daySales = completedSales.filter((sale) => new Date(sale.created_at).toDateString() === date.toDateString());
      return {
        day: new Intl.DateTimeFormat("en-KE", { weekday: "short" }).format(date),
        amount: daySales.reduce((total, sale) => total + sale.total_cents, 0),
        transactions: daySales.length,
      };
    });
    return days;
  }, [completedSales]);
  const recentSales = [...sales].sort((a, b) =>
    new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  ).slice(0, 5);
  const hasWeeklySales = weeklySales.some((day) => day.amount > 0);
  const paymentTotals = useMemo(() => {
    const totals = new Map<string, number>();
    todaySales.forEach((sale) => totals.set(sale.payment_method, (totals.get(sale.payment_method) || 0) + sale.total_cents));
    return [...totals.entries()].sort((a, b) => b[1] - a[1]);
  }, [todaySales]);
  const paymentTotal = paymentTotals.reduce((total, [, amount]) => total + amount, 0);

  if (loading) return <div className="page-wrap"><div className="page-loading"><span className="loading-spinner" />Preparing your business overview…</div></div>;

  return (
    <div className="page-wrap command-dashboard">
      <header className="command-header">
        <div className="command-title-block">
          <div className="eyebrow">HAGON / OPERATIONS</div>
          <h1>Good {today.getHours() < 12 ? "morning" : today.getHours() < 17 ? "afternoon" : "evening"}, {user?.name?.split(" ")[0] || "there"}.</h1>
          <p>{user?.store_name || "Your business"} <span className="header-dot">·</span> Your operational position at a glance</p>
        </div>
        <div className="command-header-actions">
          <div className="command-date"><CalendarDays size={15} /><span>{new Intl.DateTimeFormat("en-KE", { weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(today)}</span></div>
          <button className="button button-secondary" onClick={() => void loadDashboard()} disabled={refreshing}>
            <RefreshCw size={15} className={refreshing ? "spin" : ""} /> Refresh
          </button>
          <button className="button button-primary" onClick={() => navigate("/pos")}><ShoppingCart size={15} /> Start sale</button>
        </div>
      </header>

      {error && <div className="inline-alert danger"><AlertCircle size={16} /><span>{error}</span><button onClick={() => void loadDashboard()}>Retry</button></div>}
      {!apiOnline && <div className="dashboard-connection-warning"><AlertCircle size={15} /><span>Offline view. Some figures may be cached and are not confirmed as current.</span><Link to="/reconciliation">Review sync queue <ArrowRight size={13} /></Link></div>}

      <section className="revenue-band" aria-label="Today's trading summary">
  <div className="revenue-primary">
    <span className="revenue-kicker">
      <CircleDollarSign size={15} /> TODAY'S NET SALES
    </span>
    <strong>{formatMoney(revenue)}</strong>
    <span className="revenue-caption">
      {todaySales.length} completed {todaySales.length === 1 ? "transaction" : "transactions"} today
    </span>
  </div>

  <div className="revenue-divider" />

  <div className="revenue-stat">
    <span>Average transaction</span>
    <strong>{formatMoney(averageSale)}</strong>
    <small>Per completed sale</small>
  </div>

  <div className="revenue-stat">
    <span>Stock alerts</span>
    <strong>{(lowStock.length + outOfStock.length).toLocaleString("en-KE")}</strong>
    <small>Items requiring attention</small>
  </div>
</section>

      <div className="command-section-heading"><div><span className="section-index">01</span><h2>Trading & stock position</h2></div><span className="section-note">Live business data · {apiOnline ? "API connected" : "Offline / cached"}</span></div>
      <section className="command-grid-main">
        <article className="command-panel trading-panel">
          <div className="command-panel-heading">
            <div><span className="panel-overline">PERFORMANCE</span><h3>Sales activity</h3><p>Completed sales across the last seven days</p></div>
            <Link to="/reports" className="panel-action-link">View reports <ArrowRight size={14} /></Link>
          </div>
          {hasWeeklySales ? (
            <div className="command-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={weeklySales} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                  <defs><linearGradient id="hagonSalesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--hagon-primary)" stopOpacity={0.24} /><stop offset="95%" stopColor="var(--hagon-primary)" stopOpacity={0.01} /></linearGradient></defs>
                  <CartesianGrid stroke="var(--hagon-border)" strokeDasharray="2 5" vertical={false} />
                  <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "var(--hagon-text-muted)", fontSize: 11 }} dy={9} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: "var(--hagon-text-muted)", fontSize: 10 }} tickFormatter={currencyCompact} width={48} />
                  <Tooltip formatter={(value) => [formatMoney(Number(value)), "Sales"]} labelFormatter={(label) => `${label}`} contentStyle={{ background: "var(--hagon-surface-1)", border: "1px solid var(--hagon-border)", borderRadius: 8, color: "var(--hagon-text-main)" }} />
                  <Area type="monotone" dataKey="amount" stroke="var(--hagon-primary)" strokeWidth={2.5} fill="url(#hagonSalesFill)" activeDot={{ r: 5, strokeWidth: 0 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="trading-empty">
              <div className="empty-illustration"><ShoppingBag size={22} /></div>
              <div><strong>No sales activity yet</strong><p>Once completed transactions are recorded, your seven-day sales trend will appear here.</p></div>
              <button className="button button-secondary" onClick={() => navigate("/pos")}><Plus size={14} /> Create first sale</button>
            </div>
          )}
          {hasWeeklySales && <div className="chart-footline"><span>{weeklySales.reduce((sum, day) => sum + day.transactions, 0)} transactions this week</span><span>{formatMoney(weeklySales.reduce((sum, day) => sum + day.amount, 0))} total sales</span></div>}
        </article>

        <article className="command-panel stock-panel">
          <div className="command-panel-heading">
            <div><span className="panel-overline">INVENTORY CONTROL</span><h3>Stock requiring attention</h3><p>Prioritise items that may interrupt sales</p></div>
            <Boxes size={18} className="panel-heading-icon" />
          </div>
          <div className="stock-priority-list">
            <Link to="/stock" className="stock-priority-item">
              <span className="priority-marker warning"><ArrowDownRight size={15} /></span>
              <span className="priority-copy"><strong>Below reorder level</strong><small>Products approaching depletion</small></span>
              <b>{lowStock.length}</b><ArrowRight size={14} className="priority-arrow" />
            </Link>
            <Link to="/stock" className="stock-priority-item">
              <span className="priority-marker danger"><AlertCircle size={15} /></span>
              <span className="priority-copy"><strong>Out of stock</strong><small>Products unavailable for sale</small></span>
              <b>{outOfStock.length}</b><ArrowRight size={14} className="priority-arrow" />
            </Link>
          </div>
          <div className="stock-watch-footer"><span>Active catalogue</span><strong>{activeProducts.length}</strong><span>Total stock units</span><strong>{stockUnits.toLocaleString("en-KE")}</strong></div>
          <Link to="/stock" className="stock-panel-link">Open inventory control <ArrowRight size={14} /></Link>
        </article>
      </section>

      <div className="command-section-heading command-section-heading-spaced"><div><span className="section-index">02</span><h2>Daily operations</h2></div><span className="section-note">Shortcuts to the work that keeps the business moving</span></div>
      <section className="operations-strip" aria-label="Operational shortcuts">
        <Link to="/pos" className="operation-shortcut"><span className="operation-icon teal"><ShoppingCart size={18} /></span><span><strong>New sale</strong><small>Open the till</small></span><ArrowRight size={14} /></Link>
        <Link to="/stock" className="operation-shortcut"><span className="operation-icon blue"><Package size={18} /></span><span><strong>Inventory</strong><small>Products & stock</small></span><ArrowRight size={14} /></Link>
        <Link to="/grn" className="operation-shortcut"><span className="operation-icon amber"><Truck size={18} /></span><span><strong>Receive goods</strong><small>Process deliveries</small></span><ArrowRight size={14} /></Link>
        <Link to="/register" className="operation-shortcut"><span className="operation-icon violet"><Wallet size={18} /></span><span><strong>Cash register</strong><small>Manage till session</small></span><ArrowRight size={14} /></Link>
      </section>

      <div className="command-section-heading command-section-heading-spaced"><div><span className="section-index">03</span><h2>Recent transactions</h2></div><Link to="/invoices" className="panel-action-link">All sales & invoices <ArrowRight size={14} /></Link></div>
      <section className="command-panel transactions-panel">
        {recentSales.length ? (
          <div className="table-scroll"><table className="command-table"><thead><tr><th>REFERENCE</th><th>CUSTOMER</th><th>PAYMENT</th><th>DATE & TIME</th><th className="align-right">AMOUNT</th><th>STATUS</th></tr></thead><tbody>
            {recentSales.map((sale) => <tr key={sale.id} onClick={() => setSelectedSale(sale)} className="clickable-row"><td><span className="transaction-ref"><ReceiptText size={14} />{sale.receipt_no || sale.id.slice(0, 8)}</span></td><td>{sale.customer_name || "Walk-in customer"}</td><td><span className="payment-chip">{sale.payment_method.toUpperCase()}</span></td><td>{dateLabel(sale.created_at)}</td><td className="align-right amount-cell">{formatMoney(sale.total_cents)}</td><td><span className={`status-pill ${sale.status}`}>{sale.status}</span></td></tr>)}
          </tbody></table></div>
        ) : (
          <div className="transactions-empty"><div className="empty-illustration"><ClipboardList size={21} /></div><div><strong>No transactions have been recorded</strong><p>Sales completed through the POS will appear in this activity list.</p></div><Link to="/pos" className="text-link">Go to point of sale <ArrowRight size={14} /></Link></div>
        )}
      </section>

      <div className="dashboard-status-line"><span className={`sync-dot ${apiOnline ? "online" : "offline"}`} />{apiOnline ? "Connected to business API" : "Offline mode — figures may be cached"}<span className="status-separator">/</span><span>{paymentTotal > 0 ? `Today's payments: ${formatMoney(paymentTotal)}` : "No payment activity today"}</span><Link to="/reconciliation">Sync & reconciliation <ArrowRight size={12} /></Link></div>
      {selectedSale && <ReceiptModal sale={selectedSale} onClose={() => setSelectedSale(null)} />}
    </div>
  );
}
