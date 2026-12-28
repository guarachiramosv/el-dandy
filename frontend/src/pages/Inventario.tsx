import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRightLeft, Box, CalendarClock, Download, Eye, History, ImageIcon, LoaderCircle, MapPin, Printer, Search, ShoppingCart, UserRound, X } from "lucide-react";
import { Product, ProductBranchStock, ProductHistory, ProductHistoryEvent, StockMovement } from "../types";
import { useProducts } from "../hooks/useProducts";
import { fetchProductHistory, fetchStockMovements, transferStock } from "../services/inventory";
import { getCurrentUser } from "../services/auth";
import { fetchProductInventoryReport, ProductInventoryReport, ReportPeriod } from "../services/reports";
import ImageLightbox from "../components/ImageLightbox";
import { productImageUrl } from "../utils/images";
import { getErrorMessage } from "../utils/errors";
import { filterAndSortBySearch } from "../utils/fuzzySearch";

const today = new Date();
const defaultDay = today.toISOString().slice(0, 10);
const defaultMonth = today.toISOString().slice(0, 7);
const defaultYear = String(today.getFullYear());

const valueForPeriod = (period: ReportPeriod, day: string, month: string, year: string) => {
  if (period === "all") return undefined;
  if (period === "year") return year;
  if (period === "month") return month;
  return day;
};

const inventoryShelf = (ubicacion?: string | null) => ubicacion?.trim() || "Sin estante";
const sellerShelf = (product: Product, sucursalId?: string) => {
  const branch = product.stockSucursales?.find((item) => item.sucursalId === sucursalId);
  return inventoryShelf(branch?.ubicacion || (product.sucursalId === sucursalId ? product.ubicacion : null));
};
const sellerBranchName = (product: Product, user?: ReturnType<typeof getCurrentUser>) =>
  user?.sucursal?.nombre ||
  product.stockSucursales?.find((branch) => branch.sucursalId === user?.sucursalId)?.sucursal?.nombre ||
  (product.sucursalId === user?.sucursalId ? product.sucursal?.nombre : null) ||
  "Sin sucursal";
const salePriceValue = (item: { precioVenta?: number | null; precio?: number | null }) => {
  const value = item.precioVenta ?? item.precio ?? 0;
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : 0;
};
const salePriceLabel = (item: { precioVenta?: number | null; precio?: number | null }) =>
  `Bs ${salePriceValue(item).toLocaleString("es-BO")}`;
const moneyLabel = (value?: number | null) => `Bs ${(Number(value) || 0).toLocaleString("es-BO")}`;
const reaisLabel = (value?: number | null) => `R$ ${(Number(value) || 0).toLocaleString("pt-BR")}`;
const dualCurrencyLabel = (bolivianos?: number | null, reales?: number | null) => {
  if (bolivianos == null && reales == null) return "-";
  return `${moneyLabel(bolivianos)} / ${reaisLabel(reales)}`;
};
const movementTypeLabel = (type: StockMovement["tipoMovimiento"]) => ({
  COMPRA: "Entrada",
  VENTA: "Salida",
  AJUSTE: "Ajuste",
  TRANSFERENCIA_ENTRADA: "Entrada transferencia",
  TRANSFERENCIA_SALIDA: "Salida transferencia",
}[type] || type);

const normalizeBranchName = (value?: string | null) => value?.trim() || "Sin sucursal";

const formatInventoryQuantity = (value: number) => {
  if (!Number.isFinite(value)) return "0";
  return Number.isInteger(value) ? value.toLocaleString("es-BO") : value.toLocaleString("es-BO", { maximumFractionDigits: 2 });
};
const getUnitLabel = (product: Product) => product.unidadVenta === "METRO" ? "m" : "u";

const getSellerBranchStock = (product: Product, branchName: string) => {
  const matchesName = (name?: string) => name?.trim().toLowerCase() === branchName.toLowerCase();
  if (product.stockSucursales?.length) {
    return product.stockSucursales
      .filter((branch) => matchesName(branch.sucursal?.nombre) && branch.activo !== false && branch.estado !== "INACTIVO" && branch.estado !== "DESCONTINUADO")
      .reduce((total, branch) => total + (Number(branch.stock) || 0), 0);
  }
  return matchesName(product.sucursal?.nombre) ? Number(product.stock) || 0 : 0;
};

const getBranchStocks = (item: ProductInventoryReport["items"][number]) => {
  const branches = item.stockSucursales?.length
    ? item.stockSucursales
    : [{ sucursalId: item.sucursalId, sucursal: item.sucursal, stock: item.stockActual, fechaAgregado: item.fechaAgregado }];

  return branches
    .map((branch) => ({
      name: normalizeBranchName(branch.sucursal),
      stock: Number(branch.stock) || 0,
    }))
    .filter((branch) => branch.stock > 0 || branches.length === 1);
};

const getBranchStockValue = (item: ProductInventoryReport["items"][number], branchName: string) => {
  const target = branchName.trim().toLowerCase();
  const branch = getBranchStocks(item).find((itemBranch) => itemBranch.name.trim().toLowerCase() === target);
  return branch?.stock ?? 0;
};

const sanitizePdfText = (value: string) =>
  Array.from(value)
    .map((char) => {
      const code = char.charCodeAt(0);
      return (code >= 32 && code <= 126) || (code >= 160 && code <= 255) ? char : " ";
    })
    .join("");

const cleanPdfText = (value: string | number | null | undefined) =>
  sanitizePdfText(String(value ?? ""))
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");

const fitPdfText = (value: string | number | null | undefined, maxChars: number) => {
  const text = String(value ?? "");
  if (text.length <= maxChars) return text;
  return `${text.slice(0, Math.max(0, maxChars - 3))}...`;
};

const pdfText = (value: string | number | null | undefined, x: number, y: number, size = 9, bold = false) =>
  `BT /F${bold ? 2 : 1} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td (${cleanPdfText(value)}) Tj ET\n`;

const pdfFillRect = (x: number, y: number, width: number, height: number, color: string) =>
  `q ${color} rg ${x.toFixed(2)} ${y.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f Q\n`;

const pdfLine = (x1: number, y1: number, x2: number, y2: number) =>
  `q 0.86 0.88 0.91 RG 0.5 w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S Q\n`;

const inventoryPdfBytes = (report: ProductInventoryReport, variant: "period" | "current" = "period") => {
  const isCurrentInventory = variant === "current";
  const pageWidth = isCurrentInventory ? 612 : 792;
  const pageHeight = isCurrentInventory ? 792 : 612;
  const margin = 28;
  const tableTop = isCurrentInventory ? 658 : 438;
  const rowHeight = isCurrentInventory ? 22 : 24;
  const bottom = 34;
  const rowsPerPage = Math.floor((tableTop - bottom) / rowHeight);
  const columns = isCurrentInventory
      ? [
        { label: "Cod", x: 36, width: 42, chars: 8, align: "left" },
        { label: "Nombre", x: 86, width: 98, chars: 20, align: "left" },
        { label: "Cod producto", x: 192, width: 66, chars: 14, align: "left" },
        { label: "Estante", x: 266, width: 48, chars: 10, align: "left" },
        { label: "Precio", x: 322, width: 52, chars: 10, align: "right" },
        { label: "Santa Cruz", x: 382, width: 52, chars: 10, align: "right" },
        { label: "Santa Cruz 2", x: 442, width: 52, chars: 12, align: "right" },
        { label: "Cochabamba", x: 504, width: 54, chars: 10, align: "right" },
      ]
    : [
        { label: "Codigo", x: 34, width: 46, chars: 9, align: "left" },
        { label: "Producto", x: 88, width: 210, chars: 45, align: "left" },
        { label: "Sucursal", x: 306, width: 78, chars: 16, align: "left" },
        { label: "Estante", x: 392, width: 74, chars: 14, align: "left" },
        { label: "Precio venta", x: 474, width: 68, chars: 12, align: "right" },
        { label: "Stock inicio", x: 550, width: 64, chars: 10, align: "right" },
        { label: "Vendido", x: 624, width: 52, chars: 9, align: "right" },
        { label: "Stock actual", x: 684, width: 72, chars: 10, align: "right" },
      ];
  const pages: string[] = [];

  for (let start = 0; start < report.items.length || start === 0; start += rowsPerPage) {
    const pageNumber = pages.length + 1;
    const pageItems = report.items.slice(start, start + rowsPerPage);
    let content = "";
    if (isCurrentInventory) {
      content += pdfText("Inventario actual para tienda", margin, 754, 16, true);
      content += pdfText("Cod, nombre, cod producto, estante, precio y stock por sucursal", margin, 734, 9);
      content += pdfText(`Generado: ${new Date().toLocaleString("es-BO")}`, margin, 720, 9);
      content += pdfText(`Productos: ${report.totals.productos}   Stock total: ${report.totals.stockActual}`, margin, 706, 9, true);
      content += pdfText(`Pagina ${pageNumber}`, 526, 754, 9, true);
    } else {
      content += pdfText("Reporte administrativo de inventario", margin, 574, 16, true);
      content += pdfText(`Periodo: ${report.label}`, margin, 554, 9);
      content += pdfText("Sucursal: Todas", margin, 540, 9);
      content += pdfText(`Generado: ${new Date().toLocaleString("es-BO")}`, margin, 526, 9);
      content += pdfText(`Pagina ${pageNumber}`, 710, 574, 9, true);
    }

    const statWidth = 146;
    const stats = [
      ["Productos", report.totals.productos],
      ["Stock inicio", report.totals.stockInicial],
      ["Agregado", report.totals.ingresados],
      ["Vendido", report.totals.vendidos],
      ["Stock actual", report.totals.stockActual],
    ];
    if (!isCurrentInventory) {
      stats.forEach(([label, value], index) => {
        const x = margin + index * (statWidth + 6);
        content += pdfFillRect(x, 476, statWidth, 34, "0.96 0.97 0.98");
        content += pdfText(label, x + 7, 496, 7, true);
        content += pdfText(value, x + 7, 482, 11, true);
      });
    }

    content += pdfFillRect(margin, tableTop, pageWidth - margin * 2, 18, "0.94 0.95 0.97");
    columns.forEach((column) => {
      content += pdfText(column.label, column.x, tableTop + 6, 7, true);
    });

    pageItems.forEach((item, index) => {
      const y = tableTop - 18 - index * rowHeight;
      const rowValues = isCurrentInventory
        ? [
            item.codigo,
            item.descripcion,
            item.codigoRepuesto || "",
            inventoryShelf(item.ubicacion),
            salePriceLabel(item),
            `${formatInventoryQuantity(getBranchStockValue(item, "Santa Cruz"))} u`,
            `${formatInventoryQuantity(getBranchStockValue(item, "Santa Cruz 2"))} u`,
            `${formatInventoryQuantity(getBranchStockValue(item, "Cochabamba"))} u`,
          ]
        : [
            item.codigo,
            item.descripcion,
            item.sucursal,
            inventoryShelf(item.ubicacion),
            salePriceLabel(item),
            item.stockInicial,
            item.vendidos,
            item.stockActual,
          ];
      if (index % 2 === 1) content += pdfFillRect(margin, y - 4, pageWidth - margin * 2, rowHeight, "0.985 0.985 0.985");
      content += pdfLine(margin, y - 5, pageWidth - margin, y - 5);
      rowValues.forEach((value, valueIndex) => {
        const column = columns[valueIndex];
        const text = fitPdfText(value, column.chars);
        const x = column.align === "right" ? column.x + column.width - String(text).length * 4.5 : column.x;
        content += pdfText(text, x, y + 4, 7);
      });
    });

    pages.push(content);
    if (pageItems.length < rowsPerPage) break;
  }

  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
  ];
  const pageObjectNumbers: number[] = [];
  pages.forEach((content) => {
    const streamNumber = objects.length + 2;
    pageObjectNumbers.push(objects.length + 1);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamNumber} 0 R >>`);
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}endstream`);
  });
  objects[1] = `<< /Type /Pages /Kids [${pageObjectNumbers.map((number) => `${number} 0 R`).join(" ")}] /Count ${pageObjectNumbers.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => {
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Uint8Array(Array.from(pdf, (char) => char.charCodeAt(0) & 0xff));
};

const downloadInventoryPdf = (report: ProductInventoryReport, filePrefix = "inventario", variant: "period" | "current" = "period") => {
  const blob = new Blob([inventoryPdfBytes(report, variant)], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const safeLabel = report.label.replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
  link.href = url;
  link.download = `${filePrefix}-${safeLabel || report.period}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};

export default function Inventario() {
  const navigate = useNavigate();
  const user = getCurrentUser();
  const isSeller = user?.role === "SELLER";
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [tab, setTab] = useState<"PRODUCTOS" | "KARDEX" | "TRANSFERIR">("PRODUCTOS");
  const { data: products, loading, error, hasMore, loadMore } = useProducts("active", {
    search: tab === "TRANSFERIR" ? undefined : searchTerm,
    scope: isSeller ? "all" : "branch",
    refreshIntervalMs: isSeller ? 10000 : 0,
  });
  const [origen, setOrigen] = useState("");
  const [destino, setDestino] = useState("");
  const [originSearch, setOriginSearch] = useState("");
  const [destinationSearch, setDestinationSearch] = useState("");
  const [cantidad, setCantidad] = useState(1);
  const [message, setMessage] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; alt: string } | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [printPeriod, setPrintPeriod] = useState<ReportPeriod>("day");
  const [printDay, setPrintDay] = useState(defaultDay);
  const [printMonth, setPrintMonth] = useState(defaultMonth);
  const [printYear, setPrintYear] = useState(defaultYear);
  const [inventoryReport, setInventoryReport] = useState<ProductInventoryReport | null>(null);
  const [printingReport, setPrintingReport] = useState(false);
  const [downloadingReport, setDownloadingReport] = useState(false);
  const [downloadingCompleteInventory, setDownloadingCompleteInventory] = useState(false);

  const loadMovements = useCallback(() => fetchStockMovements().then(setMovements).catch((err: unknown) => setMessage(getErrorMessage(err))), []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (isSeller) return;
      void loadMovements();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isSeller, loadMovements]);

  const filtered = useMemo(() => {
    return filterAndSortBySearch(
      products,
      searchTerm,
      (product) => [
        { value: product.codigo, weight: 2 },
        { value: product.codigoRepuesto, weight: 1.9 },
        { value: product.descripcion, weight: 1.5 },
        { value: product.descripcionDetallada, weight: 0.8 },
        { value: product.ubicacion, weight: 1.25 },
        { value: product.marca, weight: 1 },
        { value: product.categoria?.nombre, weight: 0.9 },
        { value: product.sucursal?.nombre, weight: 0.7 },
      ],
      (product) => product.descripcion,
    );
  }, [products, searchTerm]);

  const allOriginOptions = useMemo(() => products.flatMap((product) =>
    (product.stockSucursales || [])
      .filter((branch) => branch.activo !== false && branch.estado !== "INACTIVO" && branch.estado !== "DESCONTINUADO")
      .map((branch) => ({
        key: `${product.id}:${branch.sucursalId}`,
        product,
        branch,
      })),
  ), [products]);
  const selectedOriginOption = useMemo(() => allOriginOptions.find((option) => option.key === origen) || null, [allOriginOptions, origen]);
  const selectedOrigin = selectedOriginOption?.product || null;
  const selectedOriginBranch = selectedOriginOption?.branch || null;
  const selectedDestination = useMemo(() => selectedOrigin?.stockSucursales?.find((branch) => branch.sucursalId === destino) || null, [destino, selectedOrigin]);
  const transferSearchFields = useCallback((option: (typeof allOriginOptions)[number]) => [
    { value: option.product.codigo, weight: 2 },
    { value: option.product.codigoRepuesto, weight: 1.9 },
    { value: option.product.descripcion, weight: 1.5 },
    { value: option.branch.ubicacion, weight: 1.25 },
    { value: option.product.marca, weight: 1 },
    { value: option.branch.sucursal?.nombre, weight: 0.8 },
  ], []);
  const branchTransferLabel = useCallback((branch: ProductBranchStock) =>
    `${selectedOrigin?.codigo || ""} - ${selectedOrigin?.descripcion || ""} - ${branch.sucursal?.nombre || "Sucursal"} - Estante ${inventoryShelf(branch.ubicacion || (selectedOrigin?.sucursalId === branch.sucursalId ? selectedOrigin?.ubicacion : null))} - Stock ${branch.stock} ${selectedOrigin ? getUnitLabel(selectedOrigin) : "u"}`,
  [selectedOrigin]);
  const originOptions = useMemo(() => {
    if (!originSearch.trim()) return allOriginOptions;
    return filterAndSortBySearch(allOriginOptions, originSearch, transferSearchFields, (option) => option.product.descripcion);
  }, [allOriginOptions, originSearch, transferSearchFields]);
  const destinationOptions = useMemo(() => {
    if (!selectedOrigin || !selectedOriginBranch) return [];
    return (selectedOrigin.stockSucursales || []).filter((branch) =>
      branch.sucursalId !== selectedOriginBranch.sucursalId &&
      branch.activo !== false &&
      branch.estado !== "INACTIVO" &&
      branch.estado !== "DESCONTINUADO"
    );
  }, [selectedOrigin, selectedOriginBranch]);
  const filteredDestinationOptions = useMemo(() => {
    if (!destinationSearch.trim()) return destinationOptions;
    const term = destinationSearch.trim().toLowerCase();
    return destinationOptions.filter((branch) =>
      selectedOrigin?.codigo.toLowerCase().includes(term) ||
      selectedOrigin?.descripcion.toLowerCase().includes(term) ||
      selectedOrigin?.marca.toLowerCase().includes(term) ||
      branch.sucursal?.nombre?.toLowerCase().includes(term) ||
      branch.ubicacion?.toLowerCase().includes(term)
    );
  }, [destinationOptions, destinationSearch, selectedOrigin]);

  useEffect(() => {
    if (!selectedOrigin || !destino) return;
    const stillValid = destinationOptions.some((branch) => branch.sucursalId === destino);
    if (stillValid) return;
    const clearDestination = window.setTimeout(() => setDestino(""), 0);
    return () => window.clearTimeout(clearDestination);
  }, [destinationOptions, destino, selectedOrigin]);

  useEffect(() => {
    const clearSearch = window.setTimeout(() => setDestinationSearch(""), 0);
    return () => window.clearTimeout(clearSearch);
  }, [origen]);

  const getCoverImage = (product: Product) => product.imagenes?.[0]?.url || product.imagen;
  const getProductImages = (product: Product) => {
    const urls = [
      ...(product.imagenes?.map((image) => image.url) || []),
      product.imagen,
    ].filter((url): url is string => Boolean(url));
    return Array.from(new Set(urls)).map((url) => productImageUrl(url)).filter((url): url is string => Boolean(url));
  };
  const sendToPointOfSale = (product: Product) => {
    if (!isSeller) return;
    if (product.stock <= 0) {
      setMessage("Este producto no tiene stock disponible para vender.");
      return;
    }
    navigate("/seller/ventas", { state: { addProductId: product.id } });
  };

  const submitTransfer = async () => {
    if (!user) return setMessage("Sesion requerida");
    if (!selectedOrigin || !selectedOriginBranch) return setMessage("Selecciona el producto que sale de la sucursal origen.");
    if (!selectedDestination) return setMessage("Selecciona la sucursal destino para el mismo codigo.");
    if (selectedOriginBranch.sucursalId === selectedDestination.sucursalId) {
      return setMessage("La sucursal origen y destino deben ser diferentes.");
    }
    if (!Number.isFinite(cantidad) || cantidad <= 0) return setMessage("La cantidad debe ser mayor a cero.");
    if (selectedOriginBranch.stock < cantidad) {
      return setMessage(`Stock insuficiente en ${selectedOriginBranch.sucursal?.nombre || "origen"}. Disponible: ${selectedOriginBranch.stock}`);
    }
    try {
      await transferStock({
        productoOrigenId: selectedOrigin.id,
        productoDestinoId: selectedOrigin.id,
        sucursalOrigenId: selectedOriginBranch.sucursalId,
        sucursalDestinoId: selectedDestination.sucursalId,
        cantidad,
        usuarioId: user.id,
      });
      setMessage(`Transferencia registrada: ${cantidad} ${getUnitLabel(selectedOrigin)} de ${selectedOriginBranch.sucursal?.nombre || "origen"} a ${selectedDestination.sucursal?.nombre || "destino"}.`);
      setOrigen("");
      setDestino("");
      setOriginSearch("");
      setDestinationSearch("");
      setCantidad(1);
      loadMovements();
    } catch (err: unknown) {
      setMessage(getErrorMessage(err));
    }
  };

  const handlePrintInventory = async () => {
    if (isSeller) {
      setMessage("El vendedor solo puede consultar inventario.");
      return;
    }
    setMessage(null);
    setPrintingReport(true);
    try {
      const report = await fetchProductInventoryReport({
        period: printPeriod,
        value: valueForPeriod(printPeriod, printDay, printMonth, printYear),
      });
      setInventoryReport(report);
      window.setTimeout(() => window.print(), 250);
    } catch (err: unknown) {
      setMessage(getErrorMessage(err, "No se pudo preparar el reporte de inventario."));
    } finally {
      setPrintingReport(false);
    }
  };

  const handleDownloadInventory = async () => {
    if (isSeller) {
      setMessage("El vendedor solo puede consultar inventario.");
      return;
    }
    setMessage(null);
    setDownloadingReport(true);
    try {
      const report = await fetchProductInventoryReport({
        period: printPeriod,
        value: valueForPeriod(printPeriod, printDay, printMonth, printYear),
      });
      setInventoryReport(report);
      downloadInventoryPdf(report);
    } catch (err: unknown) {
      setMessage(getErrorMessage(err, "No se pudo descargar el reporte de inventario."));
    } finally {
      setDownloadingReport(false);
    }
  };

  const handleDownloadAllInventory = async () => {
    if (isSeller) {
      setMessage("El vendedor solo puede consultar inventario.");
      return;
    }
    setMessage(null);
    setDownloadingReport(true);
    try {
      const report = await fetchProductInventoryReport({ period: "all" });
      setInventoryReport(report);
      downloadInventoryPdf(report);
    } catch (err: unknown) {
      setMessage(getErrorMessage(err, "No se pudo descargar todo el inventario."));
    } finally {
      setDownloadingReport(false);
    }
  };

  const handleDownloadCurrentInventory = async () => {
    if (isSeller) {
      setMessage("El vendedor solo puede consultar inventario.");
      return;
    }
    setMessage(null);
    setDownloadingCompleteInventory(true);
    try {
      const report = await fetchProductInventoryReport({ period: "all" });
      const currentReport = { ...report, label: "Inventario actual" };
      setInventoryReport(currentReport);
      downloadInventoryPdf(currentReport, `inventario-actual-${defaultDay}`, "current");
    } catch (err: unknown) {
      setMessage(getErrorMessage(err, "No se pudo descargar el inventario actual."));
    } finally {
      setDownloadingCompleteInventory(false);
    }
  };



  const tabs: Array<"PRODUCTOS" | "KARDEX" | "TRANSFERIR"> = isSeller ? ["PRODUCTOS"] : ["PRODUCTOS", "KARDEX", "TRANSFERIR"];

  return (
    <div className="flex h-full flex-col space-y-6">
      <InventoryPrintStyles />

      <div className="no-print flex flex-col space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Box className="text-primary" /> Inventario Real
          </h2>
          <p className="mt-1 text-sm text-gray-400">
            {isSeller ? "Consulta de productos y stock disponible" : "Stock por sucursal, kardex, transferencias e impresion de inventario"}
          </p>
        </div>
        <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-3 lg:w-auto">
          {tabs.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTab(item)}
              className={`flex min-h-14 items-center justify-center rounded-lg px-6 text-sm font-bold transition-colors ${
                tab === item
                  ? "bg-primary-gradient text-white shadow-lg shadow-primary/20"
                  : "border border-white/10 bg-grafito-900/80 text-gray-200 hover:border-primary/40 hover:bg-grafito-700 hover:text-white"
              }`}
            >
              {item}
            </button>
          ))}
        </div>
      </div>

      {message && <div className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-primary-light">{message}</div>}

      {loading && <p role="status">Cargando productos...</p>}
      {error && <p role="alert">{error}</p>}
      {tab === "PRODUCTOS" && (
        <>
          <div className="rounded-xl border border-white/10 bg-grafito-900/80 p-4 shadow-inner">
            <div className="grid gap-4">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" />
                <input
                  className="premium-input h-14 rounded-lg pl-10 text-base"
                  placeholder="Buscar repuesto..."
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                />
              </div>

              {!isSeller && (
                <div className="grid w-full gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(180px,1fr)_minmax(180px,1fr)_repeat(4,minmax(150px,190px))]">
                  <select className="premium-input h-14 rounded-lg py-0 text-base" value={printPeriod} onChange={(event) => setPrintPeriod(event.target.value as ReportPeriod)}>
                    <option value="day">Imprimir por dia</option>
                    <option value="month">Imprimir por mes</option>
                    <option value="year">Imprimir por anio</option>
                  </select>
                  {printPeriod === "day" && <input className="premium-input h-14 rounded-lg py-0 text-base" type="date" value={printDay} onChange={(event) => setPrintDay(event.target.value)} />}
                  {printPeriod === "month" && <input className="premium-input h-14 rounded-lg py-0 text-base" type="month" value={printMonth} onChange={(event) => setPrintMonth(event.target.value)} />}
                  {printPeriod === "year" && <input className="premium-input h-14 rounded-lg py-0 text-base" type="text" inputMode="numeric" maxLength={4} value={printYear} onChange={(event) => setPrintYear(event.target.value)} />}
                  <button onClick={handlePrintInventory} disabled={printingReport || downloadingReport || downloadingCompleteInventory} className="btn-primary flex h-14 items-center justify-center gap-2 rounded-lg px-4 py-0 text-base whitespace-nowrap disabled:opacity-60">
                    <Printer size={18} /> {printingReport ? "Preparando..." : "Imprimir"}
                  </button>
                  <button onClick={handleDownloadInventory} disabled={printingReport || downloadingReport || downloadingCompleteInventory} className="btn-secondary flex h-14 items-center justify-center gap-2 rounded-lg px-4 py-0 text-base whitespace-nowrap disabled:opacity-60">
                    <Download size={18} /> {downloadingReport ? "Descargando..." : "Descargar periodo"}
                  </button>
                  <button onClick={handleDownloadAllInventory} disabled={printingReport || downloadingReport || downloadingCompleteInventory} className="btn-secondary flex h-14 items-center justify-center gap-2 rounded-lg px-4 py-0 text-base whitespace-nowrap disabled:opacity-60">
                    <Download size={18} /> Descargar historico
                  </button>
                  <button onClick={handleDownloadCurrentInventory} disabled={printingReport || downloadingReport || downloadingCompleteInventory} className="btn-secondary flex h-14 items-center justify-center gap-2 rounded-lg px-4 py-0 text-base whitespace-nowrap disabled:opacity-60">
                    <Download size={18} /> {downloadingCompleteInventory ? "Descargando..." : "Inventario actual"}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="glass-panel overflow-x-auto">
            <table className="w-full text-left">
              <thead className="border-b border-gray-700 bg-grafito-800/80 text-sm uppercase text-gray-400">
                <tr>
                  <th className="p-3">Img</th>
                  <th className="p-3">Codigo</th>
                  <th className="p-3">Producto</th>
                  {isSeller && <th className="p-3">Condicion</th>}
                  <th className="p-3">Sucursal</th>
                  <th className="p-3">Estante</th>
                  {isSeller ? (
                    <>
                      <th className="p-3">Stock Santa Cruz</th>
                      <th className="p-3">Stock Santa Cruz 2</th>
                      <th className="p-3">Stock Cochabamba</th>
                    </>
                  ) : <th className="p-3">Stock</th>}
                  <th className="p-3">Minimo</th>
                  <th className="p-3 text-right">Precio</th>
                  <th className="p-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {filtered.map((product) => {
                  const image = productImageUrl(getCoverImage(product));
                  return (
                    <tr key={product.id} className="hover:bg-grafito-800/50">
                      <td className="p-3">
                        {image ? (
                          <button type="button" onClick={() => setLightboxImage({ url: image, alt: product.descripcion })}>
                            <img src={image} alt={product.descripcion} className="h-11 w-11 rounded-lg object-cover" />
                          </button>
                        ) : (
                          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-grafito-700 text-primary">
                            <Box size={18} />
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-mono text-gray-300">
                        <span className="block">{product.codigo}</span>
                        {product.codigoRepuesto && (
                          <span className="mt-1 block text-xs text-gray-500">Rep. {product.codigoRepuesto}</span>
                        )}
                      </td>
                      <td className="p-3">
                        <p className="font-semibold text-white">{product.descripcion}</p>
                        <p className="text-sm text-gray-500">{product.marca} · {product.categoria?.nombre}</p>
                      </td>
                      {isSeller && (
                        <td className="p-3">
                          <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-bold ${product.condicion === "USADO" ? "border-amber-500/40 bg-amber-500/10 text-amber-200" : "border-green-500/40 bg-green-500/10 text-green-200"}`}>
                            {product.condicion === "USADO" ? "Usado" : "Nuevo"}
                          </span>
                        </td>
                      )}
                      <td className="p-3 text-gray-300">
                        <span className="block">{isSeller ? sellerBranchName(product, user) : product.sucursal?.nombre}</span>
                      </td>
                      <td className="p-3">
                        <span className="inline-flex rounded-lg border border-primary/30 bg-primary/10 px-3 py-1 text-sm font-bold text-primary-light">
                          {isSeller ? sellerShelf(product, user?.sucursalId) : product.ubicacion || "Sin ubicacion"}
                        </span>
                      </td>
                      {isSeller ? ["Santa Cruz", "Santa Cruz 2", "Cochabamba"].map((branchName) => {
                        const stock = getSellerBranchStock(product, branchName);
                        return (
                          <td key={branchName} className={`p-3 whitespace-nowrap font-bold ${stock <= (product.stockMinimo ?? 5) ? "text-red-300" : "text-green-300"}`}>
                            {formatInventoryQuantity(stock)} {getUnitLabel(product)}
                          </td>
                        );
                      }) : (
                        <td className={`p-3 font-bold ${product.stock <= (product.stockMinimo || 5) ? "text-red-300" : "text-green-300"}`}>
                          {product.stock} {getUnitLabel(product)}
                        </td>
                      )}
                      <td className="p-3 text-gray-300">{product.stockMinimo || 5} {getUnitLabel(product)}</td>
                      <td className="p-3 text-right text-primary-light">Bs {product.precioVenta.toLocaleString()}</td>
                      <td className="p-3">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedProduct(product)}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 bg-grafito-900/80 text-gray-300 transition-colors hover:border-primary/40 hover:text-white"
                            title="Ver detalle del producto"
                          >
                            <Eye size={17} />
                          </button>
                          {isSeller && (
                            <button
                              type="button"
                              onClick={() => sendToPointOfSale(product)}
                              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-primary-gradient px-3 text-sm font-bold text-white shadow-lg shadow-primary/20 transition-opacity hover:opacity-90 disabled:opacity-50"
                              disabled={product.stock <= 0}
                              title="Llevar al carrito"
                            >
                              <ShoppingCart size={17} /> Vender
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!loading && hasMore && <button className="btn-secondary m-3" onClick={loadMore}>Cargar 50 más</button>}
            {!loading && !error && filtered.length === 0 && (
              <div className="border-t border-gray-800 p-10 text-center text-gray-500">
                No hay productos para mostrar.
              </div>
            )}
          </div>
        </>
      )}

      {!isSeller && tab === "KARDEX" && (
        <div className="glass-panel overflow-hidden">
          <div className="flex items-center gap-2 p-4 font-semibold text-white">
            <History size={18} /> Historial de movimientos
          </div>
          <table className="w-full text-left">
            <thead className="bg-grafito-800/80 text-sm uppercase text-gray-400">
              <tr>
                <th className="p-4">Fecha</th>
                <th className="p-4">Tipo</th>
                <th className="p-4">Producto</th>
                <th className="p-4">Sucursal</th>
                <th className="p-4">Proveedor</th>
                <th className="p-4">Cantidad</th>
                <th className="p-4">Tipo cambio</th>
                <th className="p-4">Precio compra Bs / R$</th>
                <th className="p-4">Total Bs / R$</th>
                <th className="p-4">Usuario</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {movements.map((movement) => (
                <tr key={movement.id}>
                  <td className="p-4 text-gray-300">{new Date(movement.createdAt).toLocaleString("es-BO")}</td>
                  <td className="p-4 text-primary-light">{movementTypeLabel(movement.tipoMovimiento)}</td>
                  <td className="p-4 text-white">{movement.producto?.codigo} · {movement.producto?.descripcion}</td>
                  <td className="p-4 text-gray-300">{movement.sucursal?.nombre || "-"}</td>
                  <td className="p-4 text-gray-300">{movement.proveedor?.nombre || "-"}</td>
                  <td className="p-4 text-gray-300">{movement.cantidad > 0 ? `+${movement.cantidad}` : movement.cantidad}</td>
                  <td className="p-4 text-gray-300">{movement.tipoCambio != null ? `1 R$ = ${moneyLabel(movement.tipoCambio)}` : "-"}</td>
                  <td className="p-4 text-gray-300">{dualCurrencyLabel(movement.precioCompraUnitario, movement.precioCompraUnitarioReales)}</td>
                  <td className="p-4 text-white">{dualCurrencyLabel(movement.costoTotal, movement.costoTotalReales)}</td>
                  <td className="p-4 text-gray-300">{movement.usuario?.nombre || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!isSeller && tab === "TRANSFERIR" && (
        <div className="glass-panel max-w-4xl space-y-5 p-5">
          <h3 className="flex gap-2 text-xl font-bold text-white">
            <ArrowRightLeft className="text-primary" /> Transferencia entre sucursales
          </h3>
          <label className="block space-y-2">
            <span className="text-sm font-bold uppercase text-gray-400">Sale de sucursal origen</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
              <input
                className="premium-input pl-9"
                placeholder="Buscar origen por codigo o nombre..."
                value={originSearch}
                onChange={(event) => setOriginSearch(event.target.value)}
              />
            </div>
            <select className="premium-input" value={origen} onChange={(event) => setOrigen(event.target.value)}>
              <option value="">Elegir producto que sale</option>
              {originOptions.map((option) => (
                <option key={option.key} value={option.key}>
                  {`${option.product.codigo} - ${option.product.descripcion} - ${option.branch.sucursal?.nombre || "Sucursal"} - Estante ${inventoryShelf(option.branch.ubicacion || (option.product.sucursalId === option.branch.sucursalId ? option.product.ubicacion : null))} - Stock ${option.branch.stock} ${getUnitLabel(option.product)}`}
                </option>
              ))}
            </select>
          </label>
          <label className="block space-y-2">
            <span className="text-sm font-bold uppercase text-gray-400">Entra a sucursal destino</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" />
              <input
                className="premium-input pl-9 disabled:opacity-60"
                placeholder={selectedOrigin ? "Buscar destino por codigo o nombre..." : "Primero elige el origen"}
                value={destinationSearch}
                onChange={(event) => setDestinationSearch(event.target.value)}
                disabled={!selectedOrigin}
              />
            </div>
            <select className="premium-input" value={destino} onChange={(event) => setDestino(event.target.value)} disabled={!selectedOrigin}>
              <option value="">{selectedOrigin ? "Elegir destino del mismo codigo" : "Primero elige el origen"}</option>
              {filteredDestinationOptions.map((branch) => (
                <option key={branch.sucursalId} value={branch.sucursalId}>
                  {branchTransferLabel(branch)}
                </option>
              ))}
            </select>
          </label>
          <label className="block max-w-xs space-y-2">
            <span className="text-sm font-bold uppercase text-gray-400">Cantidad a mover</span>
            <input type="text" inputMode="decimal" className="premium-input" value={cantidad} onChange={(event) => setCantidad(Number(event.target.value))} />
          </label>
          {selectedOrigin && destinationOptions.length === 0 && (
            <p className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 p-3 text-sm font-semibold text-yellow-100">
              No hay otra sucursal activa preparada para el codigo {selectedOrigin.codigo}. Agrega el producto en la sucursal destino con stock 0 antes de transferir.
            </p>
          )}
          {selectedOrigin && selectedOriginBranch && selectedDestination && (
            <div className="grid gap-3 rounded-lg border border-primary/30 bg-primary/10 p-4 text-sm text-gray-200 md:grid-cols-[1fr_auto_1fr]">
              <div>
                <p className="font-bold uppercase text-primary-light">Salida</p>
                <p className="mt-1 text-white">{selectedOrigin.codigo} - {selectedOrigin.descripcion}</p>
                <p>{selectedOriginBranch.sucursal?.nombre || "Sucursal"} - Estante {inventoryShelf(selectedOriginBranch.ubicacion || (selectedOrigin.sucursalId === selectedOriginBranch.sucursalId ? selectedOrigin.ubicacion : null))} - Stock actual {selectedOriginBranch.stock} {getUnitLabel(selectedOrigin)}</p>
              </div>
              <div className="flex items-center justify-center text-primary">
                <ArrowRightLeft size={22} />
              </div>
              <div>
                <p className="font-bold uppercase text-primary-light">Entrada</p>
                <p className="mt-1 text-white">{selectedOrigin.codigo} - {selectedOrigin.descripcion}</p>
                <p>{selectedDestination.sucursal?.nombre || "Sucursal"} - Estante {inventoryShelf(selectedDestination.ubicacion || (selectedOrigin.sucursalId === selectedDestination.sucursalId ? selectedOrigin.ubicacion : null))} - Stock actual {selectedDestination.stock} {getUnitLabel(selectedOrigin)}</p>
              </div>
              <p className="text-base font-black text-white md:col-span-3">
                Se moveran {cantidad || 0} {getUnitLabel(selectedOrigin)} de {selectedOriginBranch.sucursal?.nombre || "origen"} a {selectedDestination.sucursal?.nombre || "destino"}.
              </p>
            </div>
          )}
          <button onClick={submitTransfer} className="btn-primary">Transferir stock</button>
        </div>
      )}
      </div>

      {!isSeller && <InventoryPrintArea report={inventoryReport} />}
      {selectedProduct && (
        <ProductDetailModal
          product={selectedProduct}
          images={getProductImages(selectedProduct)}
          movements={movements.filter((movement) => movement.productoId === selectedProduct.id)}
          isSeller={isSeller}
          unitLabel={getUnitLabel(selectedProduct)}
          onClose={() => setSelectedProduct(null)}
          onSendToSale={() => sendToPointOfSale(selectedProduct)}
          onOpenImage={(url) => setLightboxImage({ url, alt: selectedProduct.descripcion })}
        />
      )}
      <ImageLightbox imageUrl={lightboxImage?.url || null} alt={lightboxImage?.alt} onClose={() => setLightboxImage(null)} />
    </div>
  );
}

function ProductDetailModal({
  product,
  images,
  movements,
  isSeller,
  unitLabel,
  onClose,
  onSendToSale,
  onOpenImage,
}: {
  product: Product;
  images: string[];
  movements: StockMovement[];
  isSeller: boolean;
  unitLabel: string;
  onClose: () => void;
  onSendToSale: () => void;
  onOpenImage: (url: string) => void;
}) {
  const stockMinimo = product.stockMinimo || 5;
  const lowStock = product.stock <= stockMinimo;
  const [history, setHistory] = useState<ProductHistory | null>(null);
  const [historyLoading, setHistoryLoading] = useState(!isSeller);
  const [historyError, setHistoryError] = useState<string | null>(null);

  useEffect(() => {
    if (isSeller) return;
    let active = true;
    fetchProductHistory(product.id)
      .then((data) => { if (active) setHistory(data); })
      .catch((error: unknown) => { if (active) setHistoryError(getErrorMessage(error)); })
      .finally(() => { if (active) setHistoryLoading(false); });
    return () => { active = false; };
  }, [isSeller, product.id]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={onClose} aria-label="Cerrar detalle" />
      <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-gray-700 bg-grafito-800 shadow-premium">
        <div className="flex items-center justify-between border-b border-gray-700 bg-grafito-900/80 p-5">
          <div>
            <p className="text-sm font-semibold uppercase text-primary-light">Detalle de producto</p>
            <h3 className="mt-1 text-xl font-black text-white">{product.descripcion}</h3>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-2 text-gray-400 hover:bg-grafito-700 hover:text-white">
            <X size={22} />
          </button>
        </div>

        <div className="grid min-h-0 gap-5 overflow-y-auto p-5 lg:grid-cols-[360px_1fr]">
          <div className="space-y-3">
            {images.length > 0 ? (
              <>
                <button type="button" onClick={() => onOpenImage(images[0])} className="block w-full overflow-hidden rounded-xl border border-gray-700 bg-grafito-900">
                  <img src={images[0]} alt={product.descripcion} className="h-72 w-full object-cover" />
                </button>
                {images.length > 1 && (
                  <div className="grid grid-cols-4 gap-2">
                    {images.map((image) => (
                      <button key={image} type="button" onClick={() => onOpenImage(image)} className="overflow-hidden rounded-lg border border-gray-700 bg-grafito-900">
                        <img src={image} alt={product.descripcion} className="h-20 w-full object-cover" />
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="flex h-72 flex-col items-center justify-center rounded-xl border border-gray-700 bg-grafito-900 text-gray-500">
                <ImageIcon size={38} />
                <span className="mt-2 text-sm">Sin imagen registrada</span>
              </div>
            )}
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              <DetailCard label="Codigo" value={product.codigo} />
              <DetailCard label="Codigo repuesto" value={product.codigoRepuesto || "Sin codigo"} />
              <DetailCard label="Marca" value={product.marca || "Sin marca"} />
              <DetailCard label="Categoria" value={product.categoria?.nombre || "Sin categoria"} />
              <DetailCard label="Sucursal" value={product.sucursal?.nombre || "Sin sucursal"} />
              <DetailCard label="Estante" value={product.ubicacion || "Sin ubicacion"} highlight />
              <DetailCard label="Condicion" value={product.condicion} />
              <DetailCard label="Precio venta" value={`Bs ${product.precioVenta.toLocaleString("es-BO")}`} highlight />
              <DetailCard label="Precio compra (Bs)" value={moneyLabel(product.precioCompra)} />
              <DetailCard label="Precio compra (R$)" value={reaisLabel(product.precioCompraReales)} />
              <DetailCard label="Tipo de cambio" value={product.tipoCambioCompra ? `1 R$ = ${moneyLabel(product.tipoCambioCompra)}` : "Sin registrar"} />
            </div>

            {product.descripcionDetallada?.trim() && (
              <div className="rounded-xl border border-gray-700 bg-grafito-900/50 p-4">
                <p className="text-sm font-bold uppercase text-gray-400">Descripcion profunda</p>
                <p className="mt-2 whitespace-pre-line text-sm leading-6 text-gray-200">{product.descripcionDetallada}</p>
              </div>
            )}

            <div className="rounded-xl border border-gray-700 bg-grafito-900/50 p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm uppercase text-gray-500">Stock disponible</p>
                  <p className={`mt-1 text-3xl font-black ${lowStock ? "text-red-300" : "text-green-300"}`}>
                    {product.stock} {unitLabel}
                  </p>
                </div>
                <div className="text-sm text-gray-400">
                  Minimo: <span className="font-bold text-gray-200">{stockMinimo} {unitLabel}</span>
                </div>
              </div>
            </div>

            {product.stockSucursales && product.stockSucursales.length > 0 && (
              <div className="rounded-xl border border-gray-700 bg-grafito-900/50 p-4">
                <p className="mb-3 text-sm font-bold uppercase text-gray-400">Stock por sucursal</p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {product.stockSucursales.map((item) => (
                    <div key={item.id} className="rounded-lg border border-gray-800 bg-black/20 p-3">
                      <p className="font-semibold text-white">{item.sucursal?.nombre || "Sucursal"}</p>
                      <p className="text-sm text-gray-400">{item.stock} {unitLabel} disponibles</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!isSeller ? (
              <ProductHistoryTimeline history={history} loading={historyLoading} error={historyError} unitLabel={unitLabel} />
            ) : (
              <div className="rounded-xl border border-gray-700 bg-grafito-900/50 p-4">
                <p className="mb-3 text-sm font-bold uppercase text-gray-400">Historial de inventario</p>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[760px] text-left text-sm">
                  <thead className="text-xs uppercase text-gray-500">
                    <tr>
                      <th className="p-2">Fecha</th>
                      <th className="p-2">Tipo</th>
                      <th className="p-2">Sucursal</th>
                      <th className="p-2">Proveedor</th>
                      <th className="p-2">Cantidad</th>
                      <th className="p-2">Tipo cambio</th>
                      <th className="p-2">Precio compra Bs / R$</th>
                      <th className="p-2">Total Bs / R$</th>
                      <th className="p-2">Usuario</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800">
                    {movements.map((movement) => (
                      <tr key={movement.id}>
                        <td className="p-2 text-gray-300">{new Date(movement.createdAt).toLocaleString("es-BO")}</td>
                        <td className="p-2 text-primary-light">{movementTypeLabel(movement.tipoMovimiento)}</td>
                        <td className="p-2 text-gray-300">{movement.sucursal?.nombre || "-"}</td>
                        <td className="p-2 text-gray-300">{movement.proveedor?.nombre || "-"}</td>
                        <td className="p-2 text-gray-300">{movement.cantidad > 0 ? `+${movement.cantidad}` : movement.cantidad}</td>
                        <td className="p-2 text-gray-300">{movement.tipoCambio != null ? `1 R$ = ${moneyLabel(movement.tipoCambio)}` : "-"}</td>
                        <td className="p-2 text-gray-300">{dualCurrencyLabel(movement.precioCompraUnitario, movement.precioCompraUnitarioReales)}</td>
                        <td className="p-2 text-white">{dualCurrencyLabel(movement.costoTotal, movement.costoTotalReales)}</td>
                        <td className="p-2 text-gray-300">{movement.usuario?.nombre || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                  </table>
                  {movements.length === 0 && (
                    <div className="p-4 text-center text-sm text-gray-500">Sin movimientos registrados para este producto.</div>
                  )}
                </div>
              </div>
            )}

            {isSeller && (
              <div className="flex justify-end">
                <button type="button" onClick={onSendToSale} disabled={product.stock <= 0} className="btn-primary flex items-center gap-2 disabled:opacity-50">
                  <ShoppingCart size={18} /> Llevar al carrito
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const historyValue = (value: unknown) => {
  if (value === null || value === undefined || value === "") return "Sin valor";
  if (typeof value === "boolean") return value ? "Si" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
};

const actionStyle = (action: string) => {
  if (action === "VENTA") return "border-red-500/40 bg-red-500/10 text-red-200";
  if (action === "COMPRA" || action === "STOCK_AGREGADO" || action === "RESTAURADO") return "border-green-500/40 bg-green-500/10 text-green-200";
  if (action.includes("TRANSFERENCIA") || action === "TRANSFERIDO") return "border-blue-500/40 bg-blue-500/10 text-blue-200";
  if (action === "ELIMINADO" || action === "DESCONTINUADO") return "border-red-500/40 bg-red-500/10 text-red-200";
  if (action === "EDITADO" || action === "ESTADO_CAMBIADO") return "border-violet-500/40 bg-violet-500/10 text-violet-200";
  return "border-amber-500/40 bg-amber-500/10 text-amber-100";
};

function ProductHistoryTimeline({
  history,
  loading,
  error,
  unitLabel,
}: {
  history: ProductHistory | null;
  loading: boolean;
  error: string | null;
  unitLabel: string;
}) {
  return (
    <div className="rounded-xl border border-gray-700 bg-grafito-900/50 p-4">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-bold uppercase text-gray-300"><History size={17} className="text-primary" /> Historial completo</p>
          <p className="mt-1 text-xs text-gray-500">Ediciones, ventas, compras, transferencias, ajustes y cambios de estado.</p>
        </div>
        {history && <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-bold text-primary-light">{history.total} eventos</span>}
      </div>

      {loading && <div className="flex items-center justify-center gap-2 py-10 text-gray-400"><LoaderCircle className="animate-spin" size={20} /> Cargando historial...</div>}
      {error && <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
      {!loading && !error && history?.items.length === 0 && <div className="py-8 text-center text-sm text-gray-500">No existen eventos registrados.</div>}

      <div className="relative space-y-4 before:absolute before:bottom-2 before:left-[17px] before:top-2 before:w-px before:bg-gray-700">
        {history?.items.map((event) => <ProductHistoryItem key={event.id} event={event} unitLabel={unitLabel} />)}
      </div>
    </div>
  );
}

function ProductHistoryItem({ event, unitLabel }: { event: ProductHistoryEvent; unitLabel: string }) {
  const changes = event.changes?.campos || [];
  const reference = event.reference;
  const quantity = event.cantidad == null ? null : `${event.cantidad > 0 ? "+" : ""}${formatInventoryQuantity(event.cantidad)} ${unitLabel}`;

  return (
    <article className="relative pl-11">
      <div className="absolute left-2 top-4 z-10 h-[19px] w-[19px] rounded-full border-4 border-grafito-900 bg-primary" />
      <div className="rounded-xl border border-gray-700 bg-black/20 p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="font-black text-white">{event.title}</h4>
              <span className={`rounded-full border px-2 py-0.5 text-[11px] font-bold ${actionStyle(event.action)}`}>{event.action.replaceAll("_", " ")}</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400">
              <span className="flex items-center gap-1"><CalendarClock size={14} /> {new Date(event.createdAt).toLocaleString("es-BO", { timeZone: "America/La_Paz" })}</span>
              <span className="flex items-center gap-1"><UserRound size={14} /> {event.usuario?.nombre || "Sistema / dato historico"}{event.usuario?.email ? ` (${event.usuario.email})` : ""}</span>
              <span className="flex items-center gap-1"><MapPin size={14} /> {event.sucursal?.nombre || "Sin sucursal"}</span>
            </div>
          </div>
          {quantity && <span className={`whitespace-nowrap text-lg font-black ${event.cantidad! < 0 ? "text-red-300" : "text-green-300"}`}>{quantity}</span>}
        </div>

        {event.detail && <p className="mt-3 rounded-lg bg-white/[0.04] p-3 text-sm text-gray-200">{event.detail}</p>}

        {(event.stockAnterior != null || event.stockNuevo != null || event.estadoAnterior || event.estadoNuevo) && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {event.stockAnterior != null && event.stockNuevo != null && (
              <div className="rounded-lg border border-gray-800 bg-grafito-900/60 p-3 text-sm text-gray-300">Stock: <strong className="text-white">{formatInventoryQuantity(event.stockAnterior)} → {formatInventoryQuantity(event.stockNuevo)} {unitLabel}</strong></div>
            )}
            {(event.estadoAnterior || event.estadoNuevo) && (
              <div className="rounded-lg border border-gray-800 bg-grafito-900/60 p-3 text-sm text-gray-300">Estado: <strong className="text-white">{event.estadoAnterior || "-"} → {event.estadoNuevo || "-"}</strong></div>
            )}
          </div>
        )}

        {changes.length > 0 && (
          <div className="mt-3 overflow-hidden rounded-lg border border-gray-800">
            {changes.map((change, index) => (
              <div key={`${change.campo || change.etiqueta}-${index}`} className="grid gap-1 border-b border-gray-800 p-3 text-sm last:border-b-0 sm:grid-cols-[150px_1fr]">
                <span className="font-semibold text-gray-300">{change.etiqueta || change.campo || "Campo"}</span>
                <span className="text-gray-400"><span className="text-red-200 line-through">{historyValue(change.anterior)}</span> <span className="px-2 text-gray-600">→</span> <span className="font-semibold text-green-200">{historyValue(change.nuevo)}</span></span>
              </div>
            ))}
          </div>
        )}

        {reference && (
          <div className="mt-3 rounded-lg border border-primary/20 bg-primary/5 p-3 text-xs text-gray-300">
            <p className="font-bold text-primary-light">{reference.label}</p>
            {reference.fechaNegocio && <p className="mt-1 text-xs text-gray-300">Fecha de caja / reporte: {new Date(reference.fechaNegocio).toLocaleDateString("es-BO", { timeZone: "America/La_Paz" })}</p>}
            {reference.esCorreccionCierre && <p className="mt-1 text-xs text-amber-300">Corrección de cierre: {reference.motivoCorreccion || "Sin motivo registrado"}</p>}
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {reference.cliente && <span>Cliente: {reference.cliente}</span>}
              {reference.proveedor && <span>Proveedor: {reference.proveedor}</span>}
              {reference.origen && <span>Origen: {reference.origen}</span>}
              {reference.destino && <span>Destino: {reference.destino}</span>}
              {reference.metodoPago && <span>Pago: {reference.metodoPago}</span>}
              {reference.tipoVenta && <span>Venta: {reference.tipoVenta}</span>}
              {reference.estadoPago && <span>Estado pago: {reference.estadoPago}</span>}
              {reference.precioUnitario != null && <span>Precio unitario: {moneyLabel(reference.precioUnitario)}</span>}
              {reference.subtotalLinea != null && <span>Subtotal del producto: {moneyLabel(reference.subtotalLinea)}</span>}
              {reference.totalVenta != null && <span>Total venta: {moneyLabel(reference.totalVenta)}</span>}
              {reference.totalCompra != null && <span>Total compra: {moneyLabel(reference.totalCompra)}</span>}
              {reference.comprobante && <span>Comprobante: {reference.comprobante}</span>}
            </div>
          </div>
        )}

        {event.purchase && (
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-400">
            {event.purchase.proveedor && <span>Proveedor: {event.purchase.proveedor}</span>}
            {event.purchase.precioUnitario != null && <span>Compra unit.: {moneyLabel(event.purchase.precioUnitario)}</span>}
            {event.purchase.precioUnitarioReales != null && <span>Compra unit.: {reaisLabel(event.purchase.precioUnitarioReales)}</span>}
            {event.purchase.tipoCambio != null && <span>Cambio: {event.purchase.tipoCambio}</span>}
            {event.purchase.costoTotal != null && <span>Total: {moneyLabel(event.purchase.costoTotal)}</span>}
            {event.purchase.costoTotalReales != null && <span>Total: {reaisLabel(event.purchase.costoTotalReales)}</span>}
          </div>
        )}
      </div>
    </article>
  );
}

function DetailCard({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${highlight ? "border-primary/30 bg-primary/10" : "border-gray-700 bg-grafito-900/50"}`}>
      <p className="text-xs uppercase text-gray-500">{label}</p>
      <p className={`mt-1 font-bold ${highlight ? "text-primary-light" : "text-white"}`}>{value}</p>
    </div>
  );
}

function InventoryPrintStyles() {
  return (
    <style>{`
      @media print {
        @page { margin: 10mm; size: letter landscape; }
        html, body, #root {
          width: 100% !important;
          height: auto !important;
          min-height: 0 !important;
          overflow: visible !important;
          background: #ffffff !important;
          color: #111827 !important;
        }
        body > #root > div,
        body > #root > div > div,
        main {
          display: block !important;
          width: 100% !important;
          height: auto !important;
          max-height: none !important;
          min-height: 0 !important;
          overflow: visible !important;
          padding: 0 !important;
          margin: 0 !important;
          background: #ffffff !important;
        }
        body > #root > div > aside,
        body > #root > div > div > header,
        .no-print,
        .no-print * {
          display: none !important;
        }
        body * { visibility: hidden !important; }
        #product-inventory-print, #product-inventory-print * { visibility: visible !important; }
        #product-inventory-print {
          position: static !important;
          left: 0 !important;
          top: 0 !important;
          display: block !important;
          width: 100% !important;
          height: auto !important;
          max-height: none !important;
          overflow: visible !important;
          padding: 0 !important;
          margin: 0 !important;
          border: 0 !important;
          box-shadow: none !important;
          background: #ffffff !important;
          color: #111827 !important;
          font-family: Arial, Helvetica, sans-serif !important;
          font-size: 12px !important;
          line-height: 1.25 !important;
        }
        #product-inventory-print * {
          box-shadow: none !important;
          text-shadow: none !important;
          color: #111827 !important;
          background: transparent !important;
          font-size: 12px !important;
          line-height: 1.25 !important;
        }
        #product-inventory-print h1, #product-inventory-print strong {
          color: #0a0a0a !important;
        }
        #product-inventory-print h1 {
          font-size: 20px !important;
          margin: 0 0 4px 0 !important;
        }
        #product-inventory-print .print-card {
          border: 1px solid #d1d5db !important;
          background: #ffffff !important;
          padding: 6px 8px !important;
          border-radius: 4px !important;
        }
        #product-inventory-print table {
          width: 100% !important;
          border-collapse: collapse !important;
          table-layout: fixed !important;
        }
        #product-inventory-print th:nth-child(1),
        #product-inventory-print td:nth-child(1) { width: 8% !important; }
        #product-inventory-print th:nth-child(2),
        #product-inventory-print td:nth-child(2) { width: 26% !important; }
        #product-inventory-print th:nth-child(3),
        #product-inventory-print td:nth-child(3) { width: 11% !important; }
        #product-inventory-print th:nth-child(4),
        #product-inventory-print td:nth-child(4) { width: 10% !important; }
        #product-inventory-print th:nth-child(5),
        #product-inventory-print td:nth-child(5) { width: 10% !important; }
        #product-inventory-print th:nth-child(6),
        #product-inventory-print td:nth-child(6) { width: 9% !important; }
        #product-inventory-print th:nth-child(7),
        #product-inventory-print td:nth-child(7) { width: 8% !important; }
        #product-inventory-print th:nth-child(8),
        #product-inventory-print td:nth-child(8) { width: 9% !important; }
        #product-inventory-print th:nth-child(9),
        #product-inventory-print td:nth-child(9) { width: 9% !important; }
        #product-inventory-print thead, #product-inventory-print th {
          background: #f3f4f6 !important;
          color: #111827 !important;
          font-weight: 800 !important;
        }
        #product-inventory-print td, #product-inventory-print th {
          border-bottom: 1px solid #e5e7eb !important;
          padding: 5px 6px !important;
          vertical-align: top !important;
          overflow-wrap: anywhere !important;
        }
        #product-inventory-print thead {
          display: table-header-group !important;
        }
        #product-inventory-print tfoot {
          display: table-footer-group !important;
        }
        #product-inventory-print tr {
          break-inside: avoid !important;
          page-break-inside: avoid !important;
        }
      }
    `}</style>
  );
}

function InventoryPrintArea({ report }: { report: ProductInventoryReport | null }) {
  if (!report) return <div id="product-inventory-print" className="hidden" />;

  return (
    <div id="product-inventory-print" className="hidden print:block p-6">
      <div className="mb-5 border-b border-gray-300 pb-4">
        <h1 className="text-2xl font-black text-gray-950">Reporte administrativo de inventario</h1>
        <p className="text-sm text-gray-700">Periodo: {report.label}</p>
        <p className="text-sm text-gray-700">Sucursal: Todas</p>
        <p className="text-sm text-gray-700">Generado: {new Date().toLocaleString("es-BO")}</p>
      </div>

      <div className="mb-5 grid grid-cols-5 gap-3">
        <PrintStat label="Productos" value={String(report.totals.productos)} />
        <PrintStat label="Stock inicio" value={String(report.totals.stockInicial)} />
        <PrintStat label="Agregado" value={String(report.totals.ingresados)} />
        <PrintStat label="Vendido" value={String(report.totals.vendidos)} />
        <PrintStat label="Stock actual" value={String(report.totals.stockActual)} />
      </div>

      <table className="w-full text-left text-sm text-gray-950">
        <thead className="bg-gray-100">
          <tr>
            <th className="p-2">Codigo</th>
            <th className="p-2">Producto</th>
            <th className="p-2">Sucursal</th>
            <th className="p-2">Estante</th>
            <th className="p-2 text-right">Precio venta</th>
            <th className="p-2 text-right">Stock inicio</th>
            <th className="p-2 text-right">Vendido</th>
            <th className="p-2 text-right">Santa Cruz</th>
            <th className="p-2 text-right">Santa Cruz 2</th>
            <th className="p-2 text-right">Cochabamba</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-200">
          {report.items.map((item) => (
            <tr key={item.productoId}>
              <td className="p-2 font-mono">{item.codigo}</td>
              <td className="p-2">
                <p className="font-semibold">{item.descripcion}</p>
                <p className="text-xs text-gray-600">{item.marca} - {item.categoria}</p>
              </td>
              <td className="p-2">{item.sucursal}</td>
              <td className="p-2">{inventoryShelf(item.ubicacion)}</td>
              <td className="p-2 text-right">{salePriceLabel(item)}</td>
              <td className="p-2 text-right">{item.stockInicial}</td>
              <td className="p-2 text-right">{item.vendidos}</td>
              <td className="p-2 text-right font-bold">{formatInventoryQuantity(getBranchStockValue(item, "Santa Cruz"))}</td>
              <td className="p-2 text-right font-bold">{formatInventoryQuantity(getBranchStockValue(item, "Santa Cruz 2"))}</td>
              <td className="p-2 text-right font-bold">{formatInventoryQuantity(getBranchStockValue(item, "Cochabamba"))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function PrintStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="print-card rounded-lg border border-gray-300 bg-white p-3">
      <p className="text-xs uppercase text-gray-600">{label}</p>
      <p className="mt-1 text-xl font-black text-gray-950">{value}</p>
    </div>
  );
}
