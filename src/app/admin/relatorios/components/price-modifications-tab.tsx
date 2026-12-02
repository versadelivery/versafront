"use client";

import { useState } from "react";
import { format, startOfMonth } from "date-fns";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, AlertTriangle, ArrowRight, Tag, Package } from "lucide-react";
import ReportExportButton from "@/components/admin/report-export-button";
import DateRangePicker from "./date-range-picker";
import { useAuditReport } from "../hooks/use-audit-report";
import { reportsService } from "../services/reports-service";

const money = (value: number | null) =>
  value == null ? "—" : value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export default function PriceModificationsTab() {
  const [startDate, setStartDate] = useState<Date>(startOfMonth(new Date()));
  const [endDate, setEndDate] = useState<Date>(new Date());
  const { data, loading, error } = useAuditReport(
    reportsService.getPriceModifications,
    format(startDate, "yyyy-MM-dd"),
    format(endDate, "yyyy-MM-dd")
  );
  const rows = data?.modifications ?? [];
  const summary = data?.summary;

  const cards = summary
    ? [
        { label: "Total Alterações", value: summary.total_modifications, icon: <Tag className="h-5 w-5 text-blue-600" /> },
        { label: "Itens Afetados", value: summary.total_items_affected, icon: <Package className="h-5 w-5 text-purple-600" /> },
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
          filename="preco-alterado"
          headers={["Item", "Data", "Campo", "Preço Anterior", "Novo Preço", "Usuário"]}
          rows={rows.map((d) => [d.item_name, d.date_label, d.field, d.old_price ?? "", d.new_price ?? "", d.user_name])}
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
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
              <CardTitle className="font-tomato">Alterações de Preço no Catálogo</CardTitle>
            </CardHeader>
            <CardContent>
              {rows.length > 0 ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Item</TableHead>
                      <TableHead>Data</TableHead>
                      <TableHead>Alteração</TableHead>
                      <TableHead>Usuário</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row, index) => (
                      <TableRow key={`${row.item_id}-${row.field}-${index}`}>
                        <TableCell className="font-medium">{row.item_name}</TableCell>
                        <TableCell className="text-muted-foreground whitespace-nowrap">{row.date_label}</TableCell>
                        <TableCell>
                          <div className="text-xs text-muted-foreground">{row.field}</div>
                          <div className="flex items-center gap-2 whitespace-nowrap">
                            <span>{money(row.old_price)}</span>
                            <ArrowRight className="h-4 w-4 text-muted-foreground" />
                            <span className="font-medium">{money(row.new_price)}</span>
                          </div>
                        </TableCell>
                        <TableCell>{row.user_name}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                  <Tag className="h-12 w-12 mb-4" />
                  <p>Nenhuma alteração de preço no período</p>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
