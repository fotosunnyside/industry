"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";

/** Validated categorical order (fixed, never cycled). Identity is always also given by legend + tooltip. */
export const CHART_COLORS = ["#3a5fa8", "#c98a00", "#2e9e6b", "#a05ac2", "#d0573a"];
const AXIS = { stroke: "#9aa3b2", fontSize: 11, tickLine: false, axisLine: false } as const;
const GRID = { stroke: "#e6e9ef", strokeDasharray: "0", vertical: false } as const;

const usd = (v: number) => v.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: v < 100 ? 2 : 0 });

export interface PricePoint {
  t: number;
  price: number;
  group: string;
  source: string;
}

/** Price over time: one scatter series per source group on a single $/unit axis. */
export function PriceHistoryChart({ points, unit, groups }: { points: PricePoint[]; unit: string; groups: string[] }) {
  if (points.length === 0) return <p className="py-10 text-center text-sm text-muted-foreground">No price observations recorded yet.</p>;
  return (
    <div className="h-72 w-full" role="img" aria-label={`Price history per ${unit}`}>
      <ResponsiveContainer>
        <ScatterChart margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} scale="time" tickFormatter={(t) => new Date(t).toLocaleDateString("en-US", { month: "short", year: "2-digit" })} {...AXIS} />
          <YAxis dataKey="price" type="number" tickFormatter={(v) => usd(v)} width={64} domain={["auto", "auto"]} {...AXIS} />
          <ZAxis range={[70, 70]} />
          <Tooltip
            cursor={{ stroke: "#9aa3b2", strokeDasharray: "3 3" }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const p = payload[0].payload as PricePoint;
              return (
                <div className="rounded-lg border bg-white px-3 py-2 text-xs shadow-md">
                  <div className="font-semibold text-foreground">{usd(p.price)} / {unit}</div>
                  <div className="text-muted-foreground">{p.source}</div>
                  <div className="text-muted-foreground">{new Date(p.t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</div>
                </div>
              );
            }}
          />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12, color: "#4b5563" }} />
          {groups.map((g, i) => (
            <Scatter key={g} name={g} data={points.filter((p) => p.group === g)} fill={CHART_COLORS[i % CHART_COLORS.length]} line={{ strokeWidth: 2 }} stroke="#fff" strokeWidth={2} />
          ))}
        </ScatterChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MoneyBars({ data, series, xKey, height = 280 }: { data: Record<string, string | number>[]; series: { key: string; label: string }[]; xKey: string; height?: number }) {
  return (
    <div style={{ height }} className="w-full" role="img" aria-label={series.map((s) => s.label).join(" and ")}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 4, left: 4 }} barGap={2} barCategoryGap="24%">
          <CartesianGrid {...GRID} />
          <XAxis dataKey={xKey} {...AXIS} />
          <YAxis tickFormatter={(v) => usd(v)} width={70} {...AXIS} />
          <Tooltip cursor={{ fill: "rgba(27,37,64,0.05)" }} formatter={(v, name) => [usd(Number(v)), String(name)]} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
          {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />}
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} fill={CHART_COLORS[i]} radius={[4, 4, 0, 0]} maxBarSize={36} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function CountLine({ data, xKey, series, height = 240, percent }: { data: Record<string, string | number | null>[]; xKey: string; series: { key: string; label: string }[]; height?: number; percent?: boolean }) {
  return (
    <div style={{ height }} className="w-full" role="img" aria-label={series.map((s) => s.label).join(", ")}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 4, left: 4 }}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey={xKey} {...AXIS} />
          <YAxis width={44} tickFormatter={(v) => (percent ? `${v}%` : String(v))} allowDecimals={false} {...AXIS} />
          <Tooltip contentStyle={{ borderRadius: 8, fontSize: 12 }} formatter={(v, n) => [percent ? `${Number(v).toFixed(0)}%` : String(v), String(n)]} />
          {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />}
          {series.map((s, i) => (
            <Line key={s.key} dataKey={s.key} name={s.label} stroke={CHART_COLORS[i]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} connectNulls />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HorizontalBars({ data, height }: { data: { label: string; value: number }[]; height?: number }) {
  return (
    <div style={{ height: height ?? Math.max(160, data.length * 34) }} className="w-full" role="img" aria-label="Breakdown">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 4 }} barCategoryGap="22%">
          <CartesianGrid {...GRID} horizontal={false} vertical />
          <XAxis type="number" tickFormatter={(v) => usd(v)} {...AXIS} />
          <YAxis type="category" dataKey="label" width={130} {...AXIS} />
          <Tooltip cursor={{ fill: "rgba(27,37,64,0.05)" }} formatter={(v) => [usd(Number(v)), "Value"]} contentStyle={{ borderRadius: 8, fontSize: 12 }} />
          <Bar dataKey="value" fill={CHART_COLORS[0]} radius={[0, 4, 4, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
