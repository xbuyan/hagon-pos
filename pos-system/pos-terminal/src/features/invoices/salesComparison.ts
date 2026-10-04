import type { Sale } from "@/types";

export type SalesPeriod = "day" | "week" | "month" | "year";

export interface SalesComparisonPoint {
  name: string;
  current: number;
  previous: number;
}

export interface SalesComparison {
  currentLabel: string;
  previousLabel: string;
  points: SalesComparisonPoint[];
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function startOfWeek(date: Date): Date {
  const start = startOfDay(date);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

function shiftMonth(date: Date, amount: number): Date {
  const result = new Date(date);
  const day = result.getDate();
  result.setDate(1);
  result.setMonth(result.getMonth() + amount);
  const lastDay = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(day, lastDay));
  return result;
}

function shiftYear(date: Date, amount: number): Date {
  const result = new Date(date);
  const month = result.getMonth();
  const day = result.getDate();
  result.setDate(1);
  result.setFullYear(result.getFullYear() + amount);
  result.setMonth(month);
  const lastDay = new Date(result.getFullYear(), month + 1, 0).getDate();
  result.setDate(Math.min(day, lastDay));
  return result;
}

function addPeriod(date: Date, period: SalesPeriod, amount: number): Date {
  if (period === "day") {
    const result = new Date(date);
    result.setDate(result.getDate() + amount);
    return result;
  }
  if (period === "week") {
    const result = new Date(date);
    result.setDate(result.getDate() + amount * 7);
    return result;
  }
  if (period === "month") return shiftMonth(date, amount);
  return shiftYear(date, amount);
}

function getBucketIndex(date: Date, start: Date, period: SalesPeriod): number {
  if (period === "day") return date.getHours();
  if (period === "week") return Math.floor((startOfDay(date).getTime() - start.getTime()) / 86400000);
  if (period === "month") return date.getDate() - 1;
  return date.getMonth();
}

export function buildSalesComparison(sales: Sale[], period: SalesPeriod, now = new Date()): SalesComparison {
  let currentStart: Date;
  let bucketCount: number;

  if (period === "day") {
    currentStart = startOfDay(now);
    bucketCount = now.getHours() + 1;
  } else if (period === "week") {
    currentStart = startOfWeek(now);
    bucketCount = Math.min(7, Math.floor((startOfDay(now).getTime() - currentStart.getTime()) / 86400000) + 1);
  } else if (period === "month") {
    currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
    bucketCount = now.getDate();
  } else {
    currentStart = new Date(now.getFullYear(), 0, 1);
    bucketCount = now.getMonth() + 1;
  }

  const previousStart = addPeriod(currentStart, period, -1);
  const currentEnd = now;
  const previousEnd = addPeriod(now, period, -1);
  const points = Array.from({ length: bucketCount }, (_, index) => ({
    name: period === "day"
      ? `${String(index).padStart(2, "0")}:00`
      : period === "week"
        ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][index]
        : period === "month"
          ? String(index + 1)
          : new Date(2000, index, 1).toLocaleString(undefined, { month: "short" }),
    current: 0,
    previous: 0,
  }));

  for (const sale of sales) {
    if (sale.status !== "completed") continue;
    const createdAt = new Date(sale.created_at);
    if (Number.isNaN(createdAt.getTime())) continue;
    const amount = sale.total_cents;
    if (createdAt >= currentStart && createdAt <= currentEnd) {
      const index = getBucketIndex(createdAt, currentStart, period);
      if (points[index]) points[index].current += amount;
    } else if (createdAt >= previousStart && createdAt <= previousEnd) {
      const index = getBucketIndex(createdAt, previousStart, period);
      if (points[index]) points[index].previous += amount;
    }
  }

  const labels: Record<SalesPeriod, [string, string]> = {
    day: ["Today", "Yesterday"],
    week: ["This week", "Last week"],
    month: ["This month to date", "Previous month to date"],
    year: ["This year to date", "Previous year to date"],
  };
  return { currentLabel: labels[period][0], previousLabel: labels[period][1], points };
}
