import type { RemachadoMovimiento } from "../../types";
import type { RemachadoSummary } from "../../services/remachado";
const money = (value: number) =>
  "Bs " + value.toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const escapeHtml = (value: string | number | null | undefined) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const getMovimientoSubject = (item: RemachadoMovimiento) => {
  if (item.medida?.medida) return item.medida.medida;
  if (item.remache?.codigo || item.remache?.nombre) {
    return [item.remache?.codigo, item.remache?.nombre].filter(Boolean).join(" - ");
  }
  return "-";
};

const writePrintDocument = (title: string, body: string) => {
  const printWindow = window.open("", "_blank", "width=900,height=700");
  if (!printWindow) {
    window.alert("No se pudo abrir la ventana de impresion.");
    return;
  }
  printWindow.document.write(`<!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>${escapeHtml(title)}</title>
          <style>
            body { font-family: Arial, sans-serif; color: #111; margin: 24px; font-size: 12px; }
            h1 { font-size: 20px; margin: 0 0 4px; }
            .meta { margin-bottom: 18px; color: #444; }
            table { width: 100%; border-collapse: collapse; }
            th, td { border: 1px solid #bbb; padding: 7px; text-align: left; vertical-align: top; }
            th { background: #f0f0f0; }
            .right { text-align: right; }
            .center { text-align: center; }
            @media print { @page { size: letter landscape; margin: 10mm; } body { margin: 0; } }
          </style>
        </head>
        <body>
          <h1>${escapeHtml(title)}</h1>
          <div class="meta">Impreso: ${escapeHtml(new Date().toLocaleString("es-BO"))}</div>
          ${body}
          <script>window.addEventListener("load", () => { window.print(); });</script>
        </body>
      </html>`);
  printWindow.document.close();
};

export function printHistorialReporte({ trabajos, movimientos }: RemachadoSummary) {
  const trabajoRows = trabajos
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(new Date(item.createdAt).toLocaleString("es-BO"))}</td>
        <td>${escapeHtml(item.medida?.medida || "-")}</td>
        <td>${escapeHtml(item.tipoTrabajo === "MEDIO_JUEGO" ? "1/2 juego" : "1 juego")}</td>
        <td>${escapeHtml(`${item.cantidadBalatas} balatas / ${item.cantidadRemaches} remaches`)}</td>
        <td>${escapeHtml(`Resortes: ${item.cantidadResortes} | Gomas: ${item.cantidadGomas} | Seguros: ${item.cantidadSeguros}`)}</td>
        <td class="right">${escapeHtml(money(item.total))}</td>
      </tr>
    `,
    )
    .join("");
  const movimientoRows = movimientos
    .map(
      (item) => `
      <tr>
        <td>${escapeHtml(new Date(item.createdAt).toLocaleString("es-BO"))}</td>
        <td>${escapeHtml(item.tipo)}</td>
        <td>${escapeHtml(getMovimientoSubject(item))}</td>
        <td class="right">${escapeHtml(item.stockAnterior)}</td>
        <td class="right">${escapeHtml(`${item.cantidad > 0 ? "+" : ""}${item.cantidad}`)}</td>
        <td class="right">${escapeHtml(item.stockNuevo)}</td>
        <td>${escapeHtml(item.usuario?.nombre || "-")}</td>
        <td>${escapeHtml(item.notas || "-")}</td>
      </tr>
    `,
    )
    .join("");
  writePrintDocument(
    "Reporte de Historial de Remachado",
    `
      <h2>Trabajos registrados</h2>
      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Medida</th>
            <th>Trabajo</th>
            <th>Balatas / Remaches</th>
            <th>Accesorios</th>
            <th>Total</th>
          </tr>
        </thead>
        <tbody>${trabajoRows || `<tr><td colspan="6" class="center">Sin trabajos registrados.</td></tr>`}</tbody>
      </table>
      <h2>Movimientos, ingresos y ediciones</h2>
      <table>
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Tipo</th>
            <th>Medida / Remache</th>
            <th>Stock Ant.</th>
            <th>Cant.</th>
            <th>Stock Nvo.</th>
            <th>Usuario</th>
            <th>Notas</th>
          </tr>
        </thead>
        <tbody>${movimientoRows || `<tr><td colspan="8" class="center">Sin movimientos registrados.</td></tr>`}</tbody>
      </table>
    `,
  );
}
