"use client";

import { useState } from "react";
import { format, startOfMonth } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, AlertTriangle, Ban, CircleDollarSign, BadgeCheck } from "lucide-react";
import ReportExportButton from "@/components/admin/report-export-button";
import DateRangePicker from "./date-range-picker";
import { useAuditReport } from "../hooks/use-audit-report";
import { reportsService } from "../services/reports-service";

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function CancelledOrdersTab() {
  const [startDate, setStartDate] = useState<Date>(startOfMonth(new Date()));
  const [endDate, setEndDate] = useState<Date>(new Date());
  const { data, loading, error } = useAuditReport(
    reportsService.getCancelledOrders,
    format(startDate, "yyyy-MM-dd"),
    format(endDate, "yyyy-MM-dd")
  );
  const rows = data?.cancellations ?? [];
  const summary = data?.summary;

  const cards = summary
    ? [
        { label: "Pedidos Cancelados", value: String(summary.total_cancelled), icon: <Ban className="h-5 w-5 text-red-600" /> },
        { label: "Valor Cancelado", value: money(summary.total_value), icon: <CircleDollarSign className="h-5 w-5 text-amber-600" /> },
        { label: "Já Pagos", value: String(summary.paid_cancelled), icon: <BadgeCheck className="h-5 w-5 text-blue-600" /> },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <DateRangePicker
          startDate={startDate}
          endDate={endDate}
          onChange={(start, end) => {
            setStartDate(start);
            setEndDate(end);
          }}
        />
        <ReportExportButton
          filename="pedidos-cancelados"
          headers={["Pedido", "Data", "Cliente", "Total", "Pagamento", "Pago", "Motivo", "Observação", "Cancelado por"]}
          rows={rows.map((d) => [d.order_id, d.date_label, d.customer_name ?? "", d.total_price, d.payment_method, d.paid ? "Sim" : "Não", d.reason_type, d.reason ?? "", d.user_name])}
          disabled={loading || !data}
        />
      </div>

      {loading && (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="h-10 w-10 animate-spin text-muted-foreground" />
        </div>
      )}

      {error && (
        <div className="flex flex-col items-center justify-center py-20 gap-4">
          <AlertTriangle className="h-10 w-10 text-red-500" />
          <p className="text-red-500">{error}</p>
        </div>
      )}

      {!loading && !error && summary && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {cards.map((card) => (
              <Card key={card.label}>
                <CardContent>
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg">{card.icon}</div>
                    <div>
                      <p className="text-sm text-muted-foreground">{card.label}</p>
                      <p className="text-2xl font-bold">{card.value}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="font-tomato">Pedidos Cancelados</CardTitle>
            </CardHeader>
            <CardContent>
              {rows.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Pedido</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead>Cliente</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Pagamento</TableHead>
                      <TableHead>Motivo</TableHead>
                      <TableHead>Cancelado por</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.order_id}>
                        <TableCell className="font-medium">#{row.order_id}</TableCell>
                        <TableCell className="text-muted-foreground whitespace-nowrap">{row.date_label}</TableCell>
                        <TableCell>{row.customer_name || "—"}</TableCell>
                        <TableCell className="text-right whitespace-nowrap">{money(row.total_price)}</TableCell>
                        <TableCell className="whitespace-nowrap">
                          {row.payment_method}
                          {row.paid && (
                            <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">Pago</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{row.reason_type}</div>
                          {row.reason && <div className="text-xs text-muted-foreground">{row.reason}</div>}
                        </TableCell>
                        <TableCell>{row.user_name}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <Ban className="h-12 w-12 mb-4" />
                  <p>Nenhum pedido cancelado no período</p>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
