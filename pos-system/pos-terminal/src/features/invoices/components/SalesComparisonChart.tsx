import { useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Sale } from "@/types";
import { formatMoney } from "@/hooks/money";
import { buildSalesComparison, type SalesPeriod } from "@/features/invoices/salesComparison";

type ChartType = "line" | "bar";

interface Props {
  sales: Sale[];
}

export default function SalesComparisonChart({ sales }: Props) {
  const [period, setPeriod] = useState<SalesPeriod>("week");
  const [chartType, setChartType] = useState<ChartType>("line");
  const comparison = buildSalesComparison(sales, period);
  const Chart = chartType === "line" ? LineChart : BarChart;

  return (
    <section style={styles.panel} aria-label="Sales comparison analysis">
      <div style={styles.header}>
        <div>
          <h2 style={styles.title}>Sales Comparison</h2>
          <p style={styles.subtitle}>Completed sales against the previous equivalent period</p>
        </div>
        <div style={styles.controls}>
          <label style={styles.control}>
            Compare
            <select style={styles.select} value={period} onChange={(event) => setPeriod(event.target.value as SalesPeriod)}>
              <option value="day">Days</option>
              <option value="week">Weeks</option>
              <option value="month">Months</option>
              <option value="year">Years</option>
            </select>
          </label>
          <label style={styles.control}>
            Graph
            <select style={styles.select} value={chartType} onChange={(event) => setChartType(event.target.value as ChartType)}>
              <option value="line">Line graph</option>
              <option value="bar">Bar graph</option>
            </select>
          </label>
        </div>
      </div>

      <div style={styles.legendLabels}>
        <span><i style={{ ...styles.dot, background: "var(--hagon-primary)" }} />{comparison.currentLabel}</span>
        <span><i style={{ ...styles.dot, background: "#8aa9bd" }} />{comparison.previousLabel}</span>
      </div>

      <div style={styles.chartWrap}>
        <ResponsiveContainer width="100%" height="100%">
          <Chart data={comparison.points} margin={{ top: 10, right: 14, left: 4, bottom: 4 }}>
            <CartesianGrid stroke="var(--hagon-border)" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" tick={{ fill: "var(--hagon-text-muted)", fontSize: 11 }} axisLine={{ stroke: "var(--hagon-border-strong)" }} tickLine={false} interval={period === "day" ? 2 : 0} />
            <YAxis tickFormatter={(value) => formatMoney(Number(value))} tick={{ fill: "var(--hagon-text-muted)", fontSize: 10 }} axisLine={false} tickLine={false} width={82} />
            <Tooltip formatter={(value) => formatMoney(Number(value ?? 0))} contentStyle={{ background: "var(--hagon-surface-2)", border: "1px solid var(--hagon-border-strong)", borderRadius: 6, color: "var(--hagon-text-pure)" }} labelStyle={{ color: "var(--hagon-text-pure)" }} />
            <Legend wrapperStyle={{ display: "none" }} />
            {chartType === "line" ? <>
              <Line type="monotone" dataKey="current" name={comparison.currentLabel} stroke="var(--hagon-primary)" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
              <Line type="monotone" dataKey="previous" name={comparison.previousLabel} stroke="#8aa9bd" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            </> : <>
              <Bar dataKey="current" name={comparison.currentLabel} fill="var(--hagon-primary)" radius={[3, 3, 0, 0]} />
              <Bar dataKey="previous" name={comparison.previousLabel} fill="#60a5fa" radius={[3, 3, 0, 0]} />
            </>}
          </Chart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: {
    padding: 18,
    border: "1px solid var(--hagon-border)",
    borderRadius: 8,
    background: "var(--hagon-surface-1)",
  },
  header: {
    display: "flex",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 16,
    flexWrap: "wrap",
  },
  title: {
    margin: 0,
    color: "var(--hagon-text-pure)",
    fontSize: 14,
    fontWeight: 800,
  },
  subtitle: {
    margin: "4px 0 0",
    color: "var(--hagon-text-muted)",
    fontSize: 11.5,
  },
  controls: {
    display: "flex",
    gap: 12,
    flexWrap: "wrap",
  },
  control: {
    display: "flex",
    alignItems: "center",
    gap: 7,
    color: "var(--hagon-text-muted)",
    fontSize: 10.5,
    fontWeight: 700,
  },
  select: {
    padding: "7px 9px",
    border: "1px solid var(--hagon-border-strong)",
    borderRadius: 5,
    background: "var(--hagon-bg)",
    color: "var(--hagon-text-main)",
    fontSize: 11,
  },
  legendLabels: {
    display: "flex",
    gap: 18,
    marginTop: 16,
    color: "var(--hagon-text-main)",
    fontSize: 11,
    flexWrap: "wrap",
  },
  dot: {
    display: "inline-block",
    width: 8,
    height: 8,
    marginRight: 6,
    borderRadius: 999,
  },
  chartWrap: {
    width: "100%",
    height: 280,
    marginTop: 8,
  },
};
