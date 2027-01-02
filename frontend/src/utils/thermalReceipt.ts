import type { DailySalesSummary, PaymentMethod, Sale } from "../types";

const TICKET_WIDTH = 40;

const money = (value: number) =>
  `${value.toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} BOB`;

const moneyShort = (value: number) =>
  `Bs ${value.toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const repeat = (char: string) => char.repeat(TICKET_WIDTH);

const normalizeText = (value: string | number | null | undefined) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const truncate = (value: string, width: number) =>
  value.length > width ? value.slice(0, Math.max(width - 1, 0)) + "." : value;

const center = (value: string) => {
  const text = truncate(normalizeText(value), TICKET_WIDTH);
  const left = Math.floor((TICKET_WIDTH - text.length) / 2);
  return `${" ".repeat(Math.max(left, 0))}${text}`;
};

const lineBetween = (left: string, right: string) => {
  const cleanLeft = normalizeText(left);
  const cleanRight = normalizeText(right);
  const spaces = Math.max(TICKET_WIDTH - cleanLeft.length - cleanRight.length, 1);
  return `${cleanLeft}${" ".repeat(spaces)}${cleanRight}`.slice(0, TICKET_WIDTH);
};

const formatDateParts = (value?: string) => {
  const date = value ? new Date(value) : new Date();
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  const day = String(safeDate.getDate()).padStart(2, "0");
  const month = String(safeDate.getMonth() + 1).padStart(2, "0");
  const year = safeDate.getFullYear();
  const hours = String(safeDate.getHours()).padStart(2, "0");
  const minutes = String(safeDate.getMinutes()).padStart(2, "0");
  return { date: `${day}/${month}/${year}`, time: `${hours}:${minutes}` };
};

const wrapText = (value: string, width: number) => {
  const words = normalizeText(value).split(" ").filter(Boolean);
  const lines: string[] = [];
  let current = "";

  words.forEach((word) => {
    if (word.length > width) {
      if (current) lines.push(current);
      lines.push(word.slice(0, width));
      current = word.slice(width);
      return;
    }
    const next = current ? `${current} ${word}` : word;
    if (next.length > width) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  });

  if (current) lines.push(current);
  return lines.length ? lines : [""];
};

const escapeHtml = (value: string | number | null | undefined) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const salePaymentLabel = (tipoVenta: "CONTADO" | "CREDITO", metodoPago: PaymentMethod) =>
  tipoVenta === "CREDITO" ? "CREDITO" : metodoPago;

const brandLogoHtml = () => `
  <svg class="brand-logo" viewBox="0 0 280 78" role="img" aria-label="Repuestos Diesel Dandy">
    <g transform="translate(13 12)">
      <circle cx="24" cy="24" r="21" fill="none" stroke="#000" stroke-width="5"/>
      <circle cx="24" cy="24" r="12" fill="none" stroke="#000" stroke-width="4"/>
      <g fill="#000">
        <rect x="21" y="-2" width="6" height="10" rx="1"/>
        <rect x="21" y="40" width="6" height="10" rx="1"/>
        <rect x="-2" y="21" width="10" height="6" rx="1"/>
        <rect x="40" y="21" width="10" height="6" rx="1"/>
      </g>
      <g transform="translate(18 12) rotate(-28 16 22)">
        <rect x="8" y="0" width="23" height="19" rx="2" fill="#000"/>
        <rect x="13" y="18" width="6" height="28" rx="2" fill="#000"/>
        <circle cx="16" cy="48" r="7" fill="none" stroke="#000" stroke-width="5"/>
      </g>
    </g>
    <text x="72" y="23" fill="#000" font-family="Arial Black, Impact, sans-serif" font-size="17" font-weight="900">REPUESTOS</text>
    <text x="72" y="50" fill="#000" font-family="Arial Black, Impact, sans-serif" font-size="26" font-weight="900">DIESEL DANDY</text>
    <text x="74" y="67" fill="#000" font-family="Arial, sans-serif" font-size="10" font-weight="900">CALIDAD Y CONFIANZA</text>
  </svg>
`;

const quantityLabel = (value: number, unit?: string | null, tipoLinea?: string | null) => {
  if (tipoLinea === "REMACHADO" || unit === "MEDIO_JUEGO" || unit === "JUEGO") {
    if (value === 0.5) return "1/2";
    if (value === 1) return "1";
  }
  const quantity = value.toLocaleString("es-BO", { maximumFractionDigits: 2 });
  if (unit === "METRO") return `${quantity} m`;
  return quantity;
};

const quantityShort = (value: number, unit?: string | null, tipoLinea?: string | null) => {
  const label = quantityLabel(value, unit, tipoLinea);
  return unit === "METRO" ? label : `${label} u`;
};

function soldProductLines(summary: DailySalesSummary) {
  const sold = new Map<string, {
    description: string;
    quantity: number;
    subtotal: number;
    discount: number;
    total: number;
    unit?: string | null;
    tipoLinea?: string | null;
  }>();

  (summary.ventas || []).forEach((sale) => {
    const details = sale.detalles || [];
    const saleSubtotal = sale.subtotal || details.reduce((sum, detail) => sum + (detail.subtotal || 0), 0);
    const saleDiscount = Math.min(Math.max(sale.descuento || 0, 0), saleSubtotal);
    let appliedDiscount = 0;

    details.forEach((detail, index) => {
      const product = detail.producto;
      const description = product?.descripcion || detail.descripcion || "Detalle de venta";
      const unit = detail.unidadVenta || product?.unidadVenta || null;
      const tipoLinea = detail.tipoLinea || null;
      const key = detail.productoId || `${tipoLinea || "LINEA"}:${description}:${unit || ""}`;
      const current = sold.get(key);
      const lineSubtotal = detail.subtotal || 0;
      const remainingDiscount = Math.max(saleDiscount - appliedDiscount, 0);
      const lineDiscount = saleSubtotal > 0
        ? index === details.length - 1
          ? remainingDiscount
          : Math.min(remainingDiscount, (lineSubtotal / saleSubtotal) * saleDiscount)
        : 0;
      appliedDiscount += lineDiscount;
      const lineTotal = Math.max(lineSubtotal - lineDiscount, 0);

      if (current) {
        current.quantity += detail.cantidad || 0;
        current.subtotal += lineSubtotal;
        current.discount += lineDiscount;
        current.total += lineTotal;
        return;
      }

      sold.set(key, {
        description,
        quantity: detail.cantidad || 0,
        subtotal: lineSubtotal,
        discount: lineDiscount,
        total: lineTotal,
        unit,
        tipoLinea,
      });
    });
  });

  return Array.from(sold.values())
    .filter((item) => item.quantity > 0)
    .sort((a, b) => normalizeText(a.description).localeCompare(normalizeText(b.description), "es"));
}

function salesDiscountTotal(summary: DailySalesSummary) {
  return (summary.ventas || []).reduce((sum, sale) => sum + (sale.descuento || 0), 0);
}

function salesSubtotal(summary: DailySalesSummary) {
  return (summary.ventas || []).reduce((sum, sale) => sum + (sale.subtotal || 0), 0);
}

function expenseItems(summary: DailySalesSummary) {
  return [...(summary.gastos?.items || [])].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

function buildCashClosingText(
  summary: DailySalesSummary,
  fallbackSellerName = "",
  options: { declaredCash?: number; notes?: string | null } = {},
) {
  const closing = summary.cierre;
  const { time } = formatDateParts(closing?.enviadoAt || closing?.createdAt);
  const grossCash = summary.totals.totalEfectivo || 0;
  const grossQr = summary.totals.totalQr || 0;
  const creditPayments = summary.cobrosCredito?.totals || { totalCobrosCredito: 0, totalEfectivo: 0, totalTransferencia: 0, totalQr: 0, totalTarjeta: 0 };
  const expenses = summary.gastos?.totals || { totalGastos: 0, totalEfectivo: 0, totalQr: 0 };
  const netCash = closing?.netoEfectivo ?? summary.netos?.totalEfectivo ?? Math.round((grossCash + creditPayments.totalEfectivo - expenses.totalEfectivo) * 100) / 100;
  const netQr = closing?.netoQr ?? summary.netos?.totalQr ?? Math.round((grossQr + creditPayments.totalQr - expenses.totalQr) * 100) / 100;
  const declaredCash = closing?.montoDeclarado ?? options.declaredCash ?? netCash;
  const difference = closing?.diferencia ?? declaredCash - netCash;
  const notes = normalizeText(closing?.notas || options.notes || "");
  const soldLines = soldProductLines(summary);
  const discountTotal = salesDiscountTotal(summary);
  const subtotalSales = salesSubtotal(summary);
  const expensesDetail = expenseItems(summary);
  const closingState = closing?.estado || "PENDIENTE";
  const closingVersion = closing?.version || 1;
  const printedAt = formatDateParts();
  const statusTitle = closingState === "APROBADO"
    ? "CIERRE APROBADO"
    : closingState === "OBSERVADO"
      ? "CIERRE OBSERVADO - NO VIGENTE"
      : "PENDIENTE DE REVISION";

  const lines = [
    repeat("="),
    center("EL DANDY"),
    center("CIERRE DE CAJA"),
    repeat("="),
    center(statusTitle),
    center(`VERSION ${closingVersion}`),
    ...(closingState === "PENDIENTE" ? [center("COMPROBANTE NO DEFINITIVO")] : []),
    repeat("="),
    ...(closing?.id ? [`ID: ${closing.id}`] : []),
    lineBetween(`Fecha: ${summary.fecha}`, `Hora: ${time}`),
    lineBetween(`Impreso: ${printedAt.date}`, printedAt.time),
    `Vendedor: ${normalizeText(closing?.usuario?.nombre || fallbackSellerName || "Vendedor")}`,
    `Estado: ${closingState}`,
    repeat("-"),
    lineBetween("Ventas:", String(summary.totals.cantidadVentas || 0)),
  ];

  if (discountTotal > 0) {
    lines.push(
      lineBetween("Subtotal ventas:", money(subtotalSales)),
      lineBetween("Descuentos:", `-${money(discountTotal)}`),
    );
  }
  lines.push(lineBetween("Total ventas:", money(summary.totals.totalVentas || 0)));

  if (soldLines.length) {
    lines.push(repeat("-"), center("PRODUCTOS VENDIDOS"));
    soldLines.forEach((item, index) => {
      const rank = `${index + 1}. `;
      const nameWidth = TICKET_WIDTH - rank.length;
      lines.push(`${rank}${truncate(normalizeText(item.description), nameWidth)}`);
      lines.push(lineBetween(quantityShort(item.quantity, item.unit, item.tipoLinea), money(item.total)));
      if (item.discount > 0.004) {
        lines.push(lineBetween("Desc aplicado:", `-${money(item.discount)}`));
      }
    });
  }

  lines.push(
    repeat("-"),
    lineBetween("Efectivo venta:", money(grossCash)),
    lineBetween("Cobro cred. efectivo:", money(creditPayments.totalEfectivo)),
    lineBetween("Gastos efectivo:", `-${money(expenses.totalEfectivo || 0)}`),
    lineBetween("EFECTIVO CIERRE:", money(netCash)),
    lineBetween("QR venta:", money(grossQr)),
    lineBetween("Cobro cred. QR:", money(creditPayments.totalQr)),
    lineBetween("Gastos QR:", `-${money(expenses.totalQr || 0)}`),
    lineBetween("QR CIERRE:", money(netQr)),
    lineBetween("Transferencia:", money(summary.totals.totalTransferencia || 0)),
    lineBetween("Tarjeta:", money(summary.totals.totalTarjeta || 0)),
    lineBetween("Credito:", money(summary.totals.totalCredito || 0)),
    lineBetween("Cobros credito:", money(creditPayments.totalCobrosCredito)),
    repeat("-"),
    lineBetween("Contado caja:", money(declaredCash)),
    lineBetween("Diferencia:", money(difference)),
    repeat("-"),
    center("EFECTIVO PARA DEPOSITO"),
    center(money(declaredCash)),
  );

  if (closing?.depositadoBanco) {
    lines.push(
      lineBetween("Depositado banco:", money(closing.montoDepositado || 0)),
      ...(closing.referenciaDeposito ? wrapText(`Ref: ${closing.referenciaDeposito}`, TICKET_WIDTH) : []),
    );
  }

  lines.push(repeat("-"), center("DETALLE GASTOS"));
  if (expensesDetail.length === 0) {
    lines.push(center("Sin gastos registrados"));
  } else {
    expensesDetail.forEach((expense, index) => {
      const { time: expenseTime } = formatDateParts(expense.createdAt);
      lines.push(`${index + 1}. ${expenseTime} ${expense.metodoPago}`);
      wrapText(expense.motivo, TICKET_WIDTH).forEach((line, lineIndex) => {
        lines.push(lineIndex === 0 ? truncate(line, TICKET_WIDTH) : `  ${truncate(line, TICKET_WIDTH - 2)}`);
      });
      if (expense.notas) {
        wrapText(`Nota: ${expense.notas}`, TICKET_WIDTH).forEach((line) => lines.push(truncate(line, TICKET_WIDTH)));
      }
      lines.push(lineBetween("Monto:", money(expense.monto)));
    });
  }

  if (notes) {
    lines.push(repeat("-"), "Nota:");
    wrapText(notes, TICKET_WIDTH).forEach((line) => lines.push(line));
  }

  if (closingState === "APROBADO") {
    lines.push(
      repeat("="),
      center("DOCUMENTO DEFINITIVO"),
      ...(closing?.administrador?.nombre ? wrapText(`Aprobado por: ${closing.administrador.nombre}`, TICKET_WIDTH) : []),
      ...(closing?.revisadoAt ? wrapText(`Aprobado: ${formatDateParts(closing.revisadoAt).date} ${formatDateParts(closing.revisadoAt).time}`, TICKET_WIDTH) : []),
      ...(closing?.notaAdministrador ? wrapText(`Nota admin: ${closing.notaAdministrador}`, TICKET_WIDTH) : []),
    );
  } else if (closingState === "PENDIENTE") {
    lines.push(
      repeat("="),
      center("RESPALDO PROVISIONAL"),
      center(`VALIDO SOLO PARA VERSION ${closingVersion}`),
      ...wrapText("Si el cierre es observado y corregido, esta impresion queda reemplazada.", TICKET_WIDTH).map(center),
    );
  } else {
    lines.push(
      repeat("="),
      center("ESTA VERSION NO ES VIGENTE"),
      ...wrapText("Corrija el cierre, reenvielo e imprima la nueva version.", TICKET_WIDTH).map(center),
    );
  }

  lines.push(
    repeat("="),
    center("Firma vendedor"),
    "",
    "____________________________",
    repeat("="),
  );

  return lines.join("\n");
}

function thermalHtml(title: string, text: string) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
      @page {
        size: 72mm auto;
        margin: 0;
      }
      * {
        box-sizing: border-box;
      }
      html,
      body {
        margin: 0;
        padding: 0;
        background: #fff;
        color: #111;
        font-family: "Courier New", Courier, monospace;
        font-size: 11px;
        line-height: 1.2;
      }
      body {
        width: 72mm;
      }
      .ticket {
        width: 72mm;
        margin: 0;
        padding: 3mm 1.5mm 6mm;
        letter-spacing: 0;
        white-space: pre;
        color: #000;
        font-size: 12px;
        font-weight: 700;
      }
      @media print {
        html,
        body {
          width: 72mm;
        }
        .ticket { width: 72mm; }
      }
    </style>
  </head>
  <body>
    <pre class="ticket">${escapeHtml(text)}</pre>
    <script>
      window.addEventListener("load", () => {
        window.focus();
        window.print();
      });
    </script>
  </body>
</html>`;
}

function saleReceiptCopyHtml(sale: Sale, fallbackSellerName: string) {
  const details = sale.detalles || [];
  const { date, time } = formatDateParts(sale.createdAt);
  const sellerName = sale.usuario?.nombre || fallbackSellerName || "Vendedor";
  const customerName = sale.cliente?.nombre || "Cliente ocasional";
  const customerNit = sale.cliente?.nit;
  const branchName = sale.sucursal?.nombre || "Sucursal";
  const paymentLabel = salePaymentLabel(sale.tipoVenta, sale.metodoPago);
  const paymentBreakdown = sale.metodoPago === "MIXTO"
    ? (sale.pagos || []).map((payment) => `
        <div><span>${escapeHtml(payment.metodoPago === "EFECTIVO" ? "Pago efectivo" : "Pago QR")}</span><strong>${escapeHtml(moneyShort(payment.monto))}</strong></div>
      `).join("")
    : "";

  const rows = details.map((detail) => {
    const product = detail.producto;
    const description = product?.descripcion || detail.descripcion || "Detalle de venta";
    const unit = detail.unidadVenta || product?.unidadVenta;

    return `
      <tr>
        <td class="item-description">
          <strong>${escapeHtml(description)}</strong>
        </td>
        <td class="numeric">${escapeHtml(quantityLabel(detail.cantidad, unit, detail.tipoLinea))}</td>
        <td class="numeric">${escapeHtml(moneyShort(detail.precioUnitario))}</td>
        <td class="numeric strong">${escapeHtml(moneyShort(detail.subtotal))}</td>
      </tr>
    `;
  }).join("");

  return `
    <section class="receipt-copy">
      <header class="brand-header">
        ${brandLogoHtml()}
      </header>

      <div class="meta-grid">
        <div>
          <span>Fecha</span>
          <strong>${escapeHtml(date)} ${escapeHtml(time)}</strong>
        </div>
        <div>
          <span>Cliente</span>
          <strong>${escapeHtml(customerName)}</strong>
        </div>
        <div>
          <span>NIT/CI</span>
          <strong>${escapeHtml(customerNit || "-")}</strong>
        </div>
        <div>
          <span>Vendedor</span>
          <strong>${escapeHtml(sellerName)}</strong>
        </div>
        <div>
          <span>Pago</span>
          <strong>${escapeHtml(paymentLabel)}</strong>
        </div>
      </div>

      <table>
        <thead>
          <tr>
            <th>Detalle</th>
            <th class="numeric">Cant.</th>
            <th class="numeric">P. Unit.</th>
            <th class="numeric">Total</th>
          </tr>
        </thead>
        <tbody>
          ${rows || `<tr><td colspan="4" class="empty">Sin productos.</td></tr>`}
        </tbody>
      </table>

      <div class="summary">
        <div><span>Subtotal</span><strong>${escapeHtml(moneyShort(sale.subtotal || 0))}</strong></div>
        <div><span>Descuento</span><strong>${escapeHtml(moneyShort(sale.descuento || 0))}</strong></div>
        ${paymentBreakdown}
        <div class="grand-total"><span>Total</span><strong>${escapeHtml(moneyShort(sale.total))}</strong></div>
        ${sale.cuenta ? `
          <div><span>Pagado</span><strong>${escapeHtml(moneyShort(sale.cuenta.montoPagado))}</strong></div>
          <div><span>Saldo pendiente</span><strong>${escapeHtml(moneyShort(sale.cuenta.saldo))}</strong></div>
        ` : ""}
      </div>

      <footer>
        <p>${escapeHtml(branchName)} - WhatsApp 76982111</p>
        <p>Sin valor fiscal</p>
        <p class="thanks">Gracias por su preferencia.</p>
      </footer>
    </section>
  `;
}

function saleReceiptHtml(title: string, copies: string) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(title)}</title>
    <style>
      @page {
        size: 70mm auto;
        margin: 0;
      }
      * {
        box-sizing: border-box;
      }
      html,
      body {
        margin: 0;
        padding: 0;
        background: #fff;
        color: #111;
        font-family: Arial, Helvetica, sans-serif;
        font-size: 10px;
        line-height: 1.25;
      }
      body {
        width: 70mm;
      }
      .receipt-copy {
        width: 70mm;
        margin: 0;
        padding: 2mm 1.2mm 5mm;
        break-after: page;
        page-break-after: always;
        color: #000;
        font-weight: 700;
      }
      .receipt-copy:last-child {
        break-after: auto;
        page-break-after: auto;
      }
      .brand-header {
        border-top: 1.5px solid #000;
        border-bottom: 1.5px solid #000;
        padding: 1mm 0 1mm;
        text-align: center;
      }
      .brand-logo {
        display: block;
        width: 63mm;
        height: 17mm;
        margin: 0 auto;
      }
      p {
        margin: 0;
      }
      .meta-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 1mm;
        margin-top: 1.5mm;
      }
      .meta-grid div {
        border: 1px solid #000;
        padding: 1mm;
      }
      .meta-grid span,
      .item-description span,
      footer {
        display: block;
        color: #000;
        font-size: 7.5px;
        font-weight: 700;
      }
      .meta-grid strong {
        display: block;
        margin-top: 0.3mm;
        font-size: 9px;
        font-weight: 900;
      }
      table {
        width: 100%;
        margin-top: 2mm;
        border-collapse: collapse;
        table-layout: fixed;
      }
      th {
        border-top: 2px solid #111;
        border-bottom: 2px solid #111;
        padding: 1mm 0.35mm;
        font-size: 7.6px;
        font-weight: 900;
        text-align: left;
        text-transform: uppercase;
      }
      th:first-child {
        width: 43%;
      }
      th:nth-child(2) {
        width: 11%;
      }
      th:nth-child(3),
      td:nth-child(3) {
        width: 21%;
      }
      th:nth-child(4) {
        width: 25%;
      }
      td {
        border-bottom: 1px solid #000;
        padding: 1.3mm 0.35mm;
        vertical-align: top;
        overflow-wrap: anywhere;
        font-size: 8.8px;
        font-weight: 800;
      }
      .item-description strong {
        display: block;
        font-size: 9.2px;
        font-weight: 900;
      }
      .numeric {
        text-align: right;
        white-space: nowrap;
        font-variant-numeric: tabular-nums;
      }
      .strong {
        font-weight: 900;
      }
      .empty {
        padding: 4mm 0;
        text-align: center;
        color: #777;
      }
      .summary {
        margin-top: 2.5mm;
        border: 1.5px solid #111;
      }
      .summary div {
        display: flex;
        justify-content: space-between;
        gap: 2mm;
        padding: 1.3mm 1.7mm;
        border-bottom: 1px solid #000;
        font-size: 9.5px;
      }
      .summary div:last-child {
        border-bottom: 0;
      }
      .grand-total {
        background: #fff;
        color: #000;
        font-size: 12px;
        font-weight: 900;
      }
      footer {
        margin-top: 2.5mm;
        text-align: center;
      }
      .thanks {
        margin-top: 1mm;
        color: #000;
        font-weight: 800;
      }
      .signature {
        margin-top: 8mm;
        border-top: 2px solid #111;
        padding-top: 1mm;
        color: #000;
        font-size: 10px;
      }
      @media print {
        html,
        body {
          width: 70mm;
        }
        .receipt-copy { width: 70mm; }
      }
    </style>
  </head>
  <body>
    ${copies}
    <script>
      window.addEventListener("load", () => {
        window.focus();
        window.print();
      });
    </script>
  </body>
</html>`;
}

export function buildThermalReceiptHtml(sale: Sale, fallbackSellerName = "") {
  return saleReceiptHtml(
    `Detalle de venta ${sale.id}`,
    saleReceiptCopyHtml(sale, fallbackSellerName),
  );
}

export function buildThermalCashClosingHtml(
  summary: DailySalesSummary,
  fallbackSellerName = "",
  options: { declaredCash?: number; notes?: string | null } = {},
) {
  return thermalHtml("Cierre de caja", buildCashClosingText(summary, fallbackSellerName, options));
}
