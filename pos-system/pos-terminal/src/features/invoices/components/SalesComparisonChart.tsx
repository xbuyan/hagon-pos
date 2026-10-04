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
        <span><i style={{ ...styles.dot, background: "#ef4444" }} />{comparison.currentLabel}</span>
        <span><i style={{ ...styles.dot, background: "#60a5fa" }} />{comparison.previousLabel}</span>
      </div>

      <div style={styles.chartWrap}>
        <ResponsiveContainer width="100%" height="100%">
          <Chart data={comparison.points} margin={{ top: 10, right: 14, left: 4, bottom: 4 }}>
            <CartesianGrid stroke="#27272a" strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" tick={{ fill: "#a1a1aa", fontSize: 11 }} axisLine={{ stroke: "#3f3f46" }} tickLine={false} interval={period === "day" ? 2 : 0} />
            <YAxis tickFormatter={(value) => formatMoney(Number(value))} tick={{ fill: "#a1a1aa", fontSize: 10 }} axisLine={false} tickLine={false} width={82} />
            <Tooltip formatter={(value) => formatMoney(Number(value ?? 0))} contentStyle={{ background: "#18181b", border: "1px solid #3f3f46", borderRadius: 6, color: "#f4f4f5" }} labelStyle={{ color: "#f4f4f5" }} />
            <Legend wrapperStyle={{ display: "none" }} />
            {chartType === "line" ? <>
              <Line type="monotone" dataKey="current" name={comparison.currentLabel} stroke="#ef4444" strokeWidth={2.5} dot={false} activeDot={{ r: 4 }} />
              <Line type="monotone" dataKey="previous" name={comparison.previousLabel} stroke="#60a5fa" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
            </> : <>
              <Bar dataKey="current" name={comparison.currentLabel} fill="#ef4444" radius={[3, 3, 0, 0]} />
              <Bar dataKey="previous" name={comparison.previousLabel} fill="#60a5fa" radius={[3, 3, 0, 0]} />
            </>}
          </Chart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  panel: { padding: 18, border: "1px solid #27272a", borderRadius: 8, background: "#121215" },
  header: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" },
  title: { margin: 0, color: "#f4f4f5", fontSize: 15, fontWeight: 800 },
  subtitle: { margin: "4px 0 0", color: "#a1a1aa", fontSize: 11.5 },
  controls: { display: "flex", gap: 10, flexWrap: "wrap" },
  control: { display: "flex", alignItems: "center", gap: 7, color: "#a1a1aa", fontSize: 11, fontWeight: 700 },
  select: { padding: "7px 9px", border: "1px solid #3f3f46", borderRadius: 5, background: "#09090b", color: "#f4f4f5", fontSize: 11.5 },
  legendLabels: { display: "flex", gap: 18, marginTop: 16, color: "#d4d4d8", fontSize: 11 },
  dot: { display: "inline-block", width: 8, height: 8, marginRight: 6, borderRadius: 999 },
  chartWrap: { width: "100%", height: 280, marginTop: 8 },
};
