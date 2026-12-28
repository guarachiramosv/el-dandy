import AdminRemachado from "./admin/AdminRemachado";
import { useLocation, useNavigate } from "react-router-dom";
import { CorrectionBanner } from "../components/pos/CorrectionBanner";
import { useEffect, useMemo, useState } from "react";
import type React from "react";
import { ArrowRight, Hammer, Plus, Printer, RefreshCcw, Search, Trash2, X } from "lucide-react";
import { getCurrentUser } from "../services/auth";
import {
  createRemachadoTrabajo,
  fetchRemachadoSummary,
} from "../services/remachado";
import { useProducts } from "../hooks/useProducts";
import { buildThermalReceiptHtml } from "../utils/thermalReceipt";
import { PaymentMethod, RemachadoMedida, RemachadoRemache, RemachadoTrabajo } from "../types";

type Tab = "TRABAJO" | "BALATAS";
type CartTrabajo = {
  id: string;
  medidaId: string;
  remacheId: string;
  tipoTrabajo: "JUEGO" | "MEDIO_JUEGO";
  notas?: string;
};
type DetailProductLine = {
  id: string;
  productoId: string;
  cantidad: number;
  precioUnitario: number;
};

const money = (value: number) => `Bs ${value.toLocaleString("es-BO", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const getErrorMessage = (error: unknown) => error instanceof Error ? error.message : "Ocurrio un error inesperado.";

const normalizeSearch = (value: string | number | null | undefined) =>
  String(value ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const quantityInputPattern = /^[0-9]*$/;

const levenshteinDistance = (left: string, right: string) => {
  if (left === right) return 0;
  if (!left) return right.length;
  if (!right) return left.length;
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  const current = Array.from({ length: right.length + 1 }, () => 0);
  for (let i = 1; i <= left.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1, previous[j - 1] + cost);
    }
    previous.splice(0, previous.length, ...current);
  }
  return previous[right.length];
};

const getApproxSearchScore = (query: string, values: Array<string | number | null | undefined>) => {
  const q = normalizeSearch(query);
  if (!q) return 0;
  const text = normalizeSearch(values.filter(Boolean).join(" "));
  if (!text) return 0;
  if (text.includes(q)) return 1000 - text.indexOf(q);

  const words = text.split(/\s+/).filter(Boolean);
  const queryWords = q.split(/\s+/).filter(Boolean);
  let score = 0;

  for (const queryWord of queryWords) {
    let best = 0;
    for (const word of words) {
      if (word.includes(queryWord) || queryWord.includes(word)) {
        best = Math.max(best, 120 - Math.abs(word.length - queryWord.length));
        continue;
      }
      const distance = levenshteinDistance(queryWord, word);
      const maxDistance = queryWord.length <= 4 ? 1 : Math.max(1, Math.floor(queryWord.length * 0.35));
      if (distance <= maxDistance) best = Math.max(best, 90 - distance * 18);
    }
    if (best === 0) return 0;
    score += best;
  }

  return score;
};

const getStockTextClass = (stock: number, stockMinimo: number) => {
  if (stock <= 0) return "p-4 font-bold text-red-300";
  if (stock <= stockMinimo) return "p-4 font-bold text-amber-300";
  return "p-4 font-bold text-green-300";
};

export default function Remachado() {
  const { search } = useLocation();
  return getCurrentUser()?.role === "ADMIN" ? <AdminRemachado /> : <SellerRemachado key={search} />;
}

function SellerRemachado() {
  const location = useLocation();
  const navigate = useNavigate();
  const correctionParams = new URLSearchParams(location.search);
  const correctionDate = correctionParams.get("fechaNegocio");
  const correctionClosingId = correctionParams.get("cierre");
  const isCorrectionMode = Boolean(correctionDate && correctionClosingId);
  const correctionAdminReason = correctionParams.get("motivo") || "";
  const [correctionReason, setCorrectionReason] = useState(correctionAdminReason);
  const user = getCurrentUser();
  const { data: products, refetch: refetchProducts } = useProducts("active", {
    scope: "all",
    refreshIntervalMs: 10000,
  });
  const [tab, setTab] = useState<Tab>("TRABAJO");
  const [medidas, setMedidas] = useState<RemachadoMedida[]>([]);
  const [remaches, setRemaches] = useState<RemachadoRemache[]>([]);
  const [cartTrabajos, setCartTrabajos] = useState<CartTrabajo[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [detailOpen, setDetailOpen] = useState(false);
  const [detailItems, setDetailItems] = useState<DetailProductLine[]>([]);
  const [detailProductId, setDetailProductId] = useState("");
  const [detailProductSearch, setDetailProductSearch] = useState("");
  const [detailQuantity, setDetailQuantity] = useState("1");
  const [descuento, setDescuento] = useState(0);

  const [trabajoForm, setTrabajoForm] = useState({
    medidaId: "",
    remacheId: "",
    tipoTrabajo: "JUEGO" as "JUEGO" | "MEDIO_JUEGO",
    metodoPago: "EFECTIVO" as PaymentMethod,
    notas: "",
  });
  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchRemachadoSummary();
      setMedidas(data.medidas);
      setRemaches(data.remaches);
      setTrabajoForm((prev) => ({
        ...prev,
        medidaId: prev.medidaId || data.medidas[0]?.id || "",
        remacheId: prev.remacheId || data.remaches[0]?.id || "",
      }));
    } catch (error) {
      setMessage(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, []);

  const selectedMedida = medidas.find((item) => item.id === trabajoForm.medidaId);
  const selectedPrice = selectedMedida
    ? trabajoForm.tipoTrabajo === "MEDIO_JUEGO" ? selectedMedida.precioMedioJuego : selectedMedida.precioJuego
    : 0;
  const selectedBalatas = trabajoForm.tipoTrabajo === "MEDIO_JUEGO" ? 2 : 4;
  const unitProducts = products.filter((product) => product.unidadVenta !== "METRO");
  const cartTotal = cartTrabajos.reduce((sum, ct) => {
    const med = medidas.find(m => m.id === ct.medidaId);
    if (!med) return sum;
    return sum + (ct.tipoTrabajo === "MEDIO_JUEGO" ? med.precioMedioJuego : med.precioJuego);
  }, 0);
  const detailSubtotal = detailItems.reduce((sum, item) => sum + item.cantidad * item.precioUnitario, 0);
  const detailTotal = Math.max(cartTotal + detailSubtotal - descuento, 0);

  const filteredMedidas = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return medidas;
    return medidas.filter((item) => item.medida.toLowerCase().includes(q) || (item.descripcion || "").toLowerCase().includes(q));
  }, [medidas, search]);

  const filteredDetailProducts = useMemo(() => {
    if (!normalizeSearch(detailProductSearch)) return [];
    return unitProducts
      .map((product) => ({
        product,
        score: getApproxSearchScore(detailProductSearch, [
          product.codigo,
          product.codigoRepuesto,
          product.descripcion,
          product.marca,
          product.ubicacion,
        ]),
      }))
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score || a.product.descripcion.localeCompare(b.product.descripcion))
      .slice(0, 8)
      .map((item) => item.product);
  }, [detailProductSearch, unitProducts]);
  const selectedDetailProduct = products.find((item) => item.id === detailProductId);
  const availableTabs: Tab[] = ["TRABAJO", "BALATAS"];

  const selectDetailProduct = (productId: string) => {
    setDetailProductId(productId);
    const product = products.find((item) => item.id === productId);
    if (product) setDetailProductSearch(`${product.codigo} - ${product.descripcion}`);
  };

  const addToCart = () => {
    if (!trabajoForm.medidaId) return setMessage("Selecciona la medida de balata.");
    setCartTrabajos(prev => [
      ...prev,
      {
        id: Date.now().toString() + Math.random().toString(),
        medidaId: trabajoForm.medidaId,
        remacheId: trabajoForm.remacheId,
        tipoTrabajo: trabajoForm.tipoTrabajo,
        notas: trabajoForm.notas
      }
    ]);
    setTrabajoForm(prev => ({...prev, notas: ""}));
    setMessage(null);
  };

  const removeFromCart = (id: string) => {
    setCartTrabajos(prev => prev.filter(t => t.id !== id));
  };

  const openDetail = () => {
    if (cartTrabajos.length === 0) return setMessage("Agrega al menos un trabajo a la lista.");
    setMessage(null);
    setDescuento(0);
    setDetailOpen(true);
  };

  const addDetailProduct = () => {
    const product = products.find((item) => item.id === detailProductId);
    const cantidad = Number(detailQuantity);
    if (!product) return setMessage("Selecciona un producto del inventario.");
    if (!Number.isFinite(cantidad) || cantidad <= 0) return setMessage("La cantidad debe ser mayor a cero.");
    const precioUnitario = product.precioVenta;
    if (!Number.isFinite(precioUnitario) || precioUnitario < 0) return setMessage("El producto no tiene un precio valido.");
    setMessage(null);
    setDetailItems((prev) => [
      ...prev,
      {
        id: `${product.id}-${Date.now()}`,
        productoId: product.id,
        cantidad,
        precioUnitario,
      },
    ]);
    setDetailProductId("");
    setDetailProductSearch("");
    setDetailQuantity("1");
  };

  const removeDetailProduct = (id: string) => {
    setDetailItems((prev) => prev.filter((item) => item.id !== id));
  };

  const printTrabajo = (trabajo: RemachadoTrabajo) => {
    if (!trabajo.venta) return setMessage("No se encontro la nota de venta para imprimir.");
    const printWindow = window.open("", "_blank", "width=360,height=720");
    if (!printWindow) return setMessage("No se pudo abrir la ventana de impresion.");
    printWindow.document.write(buildThermalReceiptHtml(trabajo.venta, user?.nombre || ""));
    printWindow.document.close();
  };

  const submitTrabajo = async () => {
    if (!user) return setMessage("Debes iniciar sesion nuevamente.");
    if (cartTrabajos.length === 0) return setMessage("Agrega al menos un trabajo a la lista.");
    if (isCorrectionMode && !correctionReason.trim()) return setMessage("Explica el motivo de la correccion.");
    setSaving(true);
    setMessage(null);
    try {
      const trabajo = await createRemachadoTrabajo({
        usuarioId: user.id,
        sucursalId: user.sucursalId,
        metodoPago: trabajoForm.metodoPago,
        tipoVenta: "CONTADO",
        fechaNegocio: correctionDate,
        cierreCorregidoId: correctionClosingId,
        motivoCorreccion: isCorrectionMode ? correctionReason.trim() : null,
        trabajos: cartTrabajos.map(ct => ({
          medidaId: ct.medidaId,
          remacheId: ct.remacheId || null,
          tipoTrabajo: ct.tipoTrabajo,
          notas: ct.notas || null
        })),
        accesorios: detailItems.map((item) => ({
          productoId: item.productoId,
          cantidad: item.cantidad,
          precioUnitario: item.precioUnitario,
        })),
        notas: trabajoForm.notas || null,
        descuento: descuento > 0 ? descuento : undefined,
      });
      setMessage(isCorrectionMode ? `Remachado registrado en la caja del ${correctionDate}. Vuelve al historial para reenviar el cierre corregido.` : "Remachado registrado, venta creada y stock descontado.");
      setDetailOpen(false);
      setDetailItems([]);
      setCartTrabajos([]);
      setTrabajoForm((prev) => ({ ...prev, notas: "" }));
      await Promise.all([load(), refetchProducts({ silent: true })]);
      printTrabajo(trabajo);
    } catch (error) {
      console.error(error);
      const msg = getErrorMessage(error);
      setMessage(msg);

    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="p-6 text-white">Cargando remachado...</div>;

  return (
    <div className="flex h-full flex-col space-y-6">
      {isCorrectionMode && <CorrectionBanner dateLabel={correctionDate || ""} reason={correctionReason}
        onReasonChange={setCorrectionReason} onBack={() => navigate(`/seller/historial?fecha=${correctionDate}`)} />}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Hammer className="text-primary" /> Remachado
          </h2>
          <p className="mt-1 text-sm text-gray-400">Balatas por medida, remaches y trabajos por juego o medio juego</p>
        </div>
        <button onClick={() => void load()} className="btn-secondary flex items-center justify-center gap-2">
          <RefreshCcw size={18} /> Actualizar
        </button>
      </div>

      <div
        className="inline-flex w-full max-w-md rounded-xl border border-gray-800 bg-[#111315] p-1"
        role="tablist"
        aria-label="Secciones de remachado"
      >
        {availableTabs.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            onClick={() => setTab(item)}
            className={`min-h-10 flex-1 rounded-lg px-4 text-sm font-bold transition ${tab === item ? "bg-primary text-white shadow-sm" : "text-gray-400 hover:bg-white/5 hover:text-white"}`}
          >
            {item === "TRABAJO" ? "Registrar trabajo" : "Lista de balatas"}
          </button>
        ))}
      </div>

      {message && <div className="rounded-lg border border-primary/30 bg-primary/10 p-3 text-primary-light">{message}</div>}

      {tab === "TRABAJO" && (
        <div className="grid gap-5 xl:grid-cols-[1fr_360px]">
          <div className="glass-panel p-5">
            <h3 className="mb-4 text-xl font-bold text-white">Registrar trabajo</h3>
            <div className="grid gap-4 md:grid-cols-2">
              <Select label="Medida de balata" value={trabajoForm.medidaId} onChange={(value) => setTrabajoForm((prev) => ({ ...prev, medidaId: value }))}>
                {medidas.map((item) => <option key={item.id} value={item.id}>{item.medida} - stock {item.stockJuegos} juegos</option>)}
              </Select>
              <Select label="Remache a usar" value={trabajoForm.remacheId} onChange={(value) => setTrabajoForm((prev) => ({ ...prev, remacheId: value }))}>
                <option value="">Sin remache descontado</option>
                {remaches.map((item) => <option key={item.id} value={item.id}>{item.codigo} - {item.nombre} - stock {item.stock}</option>)}
              </Select>
              <Select label="Trabajo" value={trabajoForm.tipoTrabajo} onChange={(value) => setTrabajoForm((prev) => ({ ...prev, tipoTrabajo: value as "JUEGO" | "MEDIO_JUEGO" }))}>
                <option value="JUEGO">1 juego - 4 balatas</option>
                <option value="MEDIO_JUEGO">1/2 juego - 2 balatas</option>
              </Select>
              <Select label="Metodo de pago" value={trabajoForm.metodoPago} onChange={(value) => setTrabajoForm((prev) => ({ ...prev, metodoPago: value as PaymentMethod }))}>
                <option value="EFECTIVO">Efectivo</option>
                <option value="QR">QR</option>
                <option value="TRANSFERENCIA">Transferencia</option>
                <option value="TARJETA">Tarjeta</option>
              </Select>
              <Input label="Notas" value={trabajoForm.notas} onChange={(value) => setTrabajoForm((prev) => ({ ...prev, notas: value }))} />
            </div>

            <button onClick={addToCart} className="btn-secondary mt-5 flex items-center justify-center gap-2 w-full">
              <Plus size={18} /> Agregar a lista
            </button>
            
            {cartTrabajos.length > 0 && (
              <div className="mt-6">
                <h4 className="font-bold text-white mb-2">Trabajos en lista</h4>
                <div className="space-y-2">
                  {cartTrabajos.map(ct => {
                    const m = medidas.find(x => x.id === ct.medidaId);
                    const p = m ? (ct.tipoTrabajo === "MEDIO_JUEGO" ? m.precioMedioJuego : m.precioJuego) : 0;
                    return (
                      <div key={ct.id} className="flex justify-between items-center bg-grafito-900/50 p-2 rounded-lg border border-gray-700">
                        <div>
                          <p className="font-bold text-sm text-white">{m?.medida} - {ct.tipoTrabajo === "MEDIO_JUEGO" ? "1/2 juego" : "1 juego"}</p>
                          {ct.notas && <p className="text-xs text-gray-400">{ct.notas}</p>}
                        </div>
                        <div className="flex items-center gap-3">
                          <p className="text-primary-light font-bold">{money(p)}</p>
                          <button onClick={() => removeFromCart(ct.id)} className="text-red-400 hover:bg-red-400/20 p-1 rounded"><Trash2 size={16} /></button>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <div className="flex justify-between mt-3 font-bold text-lg text-white pt-2 border-t border-gray-700">
                  <span>Total lista:</span>
                  <span className="text-primary-light">{money(cartTotal)}</span>
                </div>
              </div>
            )}

            <button onClick={openDetail} disabled={saving || cartTrabajos.length === 0} className="btn-primary mt-5 flex items-center justify-center gap-2 w-full disabled:opacity-60">
              Pasar a detalle de venta <ArrowRight size={18} />
            </button>
          </div>

          <div className="glass-panel p-5">
            <h3 className="text-lg font-bold text-white">Resumen</h3>
            <div className="mt-4 space-y-3">
              <Stat label="Total en lista" value={`${cartTrabajos.length} trabajos`} />
              <Stat label="Subtotal Remachado" value={money(cartTotal)} />
              <Stat label="Subtotal Accesorios" value={money(detailSubtotal)} />
              <div className="pt-3 border-t border-gray-700">
                <Stat label="Total general" value={money(detailTotal)} />
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "BALATAS" && (
        <div className="w-full">
          <div className="glass-panel overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-gray-700 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-bold text-white">Medidas de balata</h3>
                <p className="mt-0.5 text-xs text-gray-500">{filteredMedidas.length} medidas disponibles</p>
              </div>
              <div className="relative w-full sm:max-w-sm">
                <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500" />
                <input className="premium-input pl-10" placeholder="Buscar medida..." value={search} onChange={(event) => setSearch(event.target.value)} />
              </div>
            </div>
            <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] table-fixed text-left">
                <colgroup>
                  <col className="w-[34%]" />
                  <col className="w-[22%]" />
                  <col className="w-[22%]" />
                  <col className="w-[22%]" />
                </colgroup>
              <thead className="bg-grafito-800/80 text-sm uppercase text-gray-400">
                  <tr>
                    <th className="p-4">Medida</th>
                    <th className="p-4">Cantidad</th>
                    <th className="p-4 text-right">Precio 1/2 juego</th>
                    <th className="p-4 text-right">Precio 1 juego</th>
                  </tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {filteredMedidas.map((item) => (
                  <tr key={item.id} className="transition-colors hover:bg-white/[0.03]">
                    <td className="p-4">
                      <p className="font-bold text-white">{item.medida}</p>
                      {item.descripcion && <p className="mt-0.5 truncate text-xs text-gray-500" title={item.descripcion}>{item.descripcion}</p>}
                    </td>
                    <td className={getStockTextClass(item.stockJuegos, item.stockMinimoJuegos)}>{item.stockJuegos} juegos</td>
                        <td className="p-4 text-right text-primary-light">{money(item.precioMedioJuego)}</td>
                        <td className="p-4 text-right text-primary-light">{money(item.precioJuego)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </div>
        </div>
      )}

      {detailOpen && (
        <div className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto p-3 sm:p-5 lg:left-64">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={saving ? undefined : () => setDetailOpen(false)} />
          <div className="relative my-auto flex max-h-[calc(100vh-2rem)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-gray-700 bg-grafito-800 shadow-premium">
            <div className="flex items-start justify-between gap-4 border-b border-gray-700 bg-grafito-900/80 p-4 sm:p-5">
              <div className="min-w-0">
                <h3 className="truncate text-xl font-bold text-white">Detalle de venta</h3>
                <p className="mt-1 text-sm text-gray-400">Agrega solo los productos que llevo este remachado.</p>
              </div>
              <button onClick={() => setDetailOpen(false)} disabled={saving} className="shrink-0 rounded-lg p-1 text-gray-400 hover:bg-white/5 hover:text-white disabled:opacity-50">
                <X size={22} />
              </button>
            </div>

            <div className="overflow-y-auto p-4 sm:p-5">
              {message && <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-red-500">{message}</div>}

              <div className="rounded-xl border border-primary/30 bg-primary/10 p-4">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-bold text-white">{selectedMedida?.medida || "Medida"} - {trabajoForm.tipoTrabajo === "MEDIO_JUEGO" ? "1/2 juego" : "1 juego"}</p>
                    <p className="text-sm text-gray-300">{selectedBalatas} balatas</p>
                  </div>
                  <p className="text-2xl font-black text-primary-light">{money(selectedPrice)}</p>
                </div>
              </div>

              <div className="mt-5 grid gap-4 xl:grid-cols-[minmax(0,1fr)_260px]">
                <div className="min-w-0">
                  <span className="mb-1 block text-sm text-gray-300">Producto del inventario</span>
                  <div className="relative mb-2">
                    <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                    <input
                      className="premium-input pl-10"
                      value={detailProductSearch}
                      onChange={(event) => {
                        setDetailProductSearch(event.target.value);
                        selectDetailProduct("");
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && filteredDetailProducts[0]) {
                          event.preventDefault();
                          selectDetailProduct(filteredDetailProducts[0].id);
                        }
                      }}
                      placeholder="Buscar por codigo o producto"
                    />
                  </div>
                  {detailProductSearch.trim() && !selectedDetailProduct && (
                    <div className="max-h-64 overflow-y-auto rounded-xl border border-gray-700 bg-grafito-900/90">
                      {filteredDetailProducts.map((product) => (
                        <button
                          key={product.id}
                          type="button"
                          onClick={() => selectDetailProduct(product.id)}
                          className="flex w-full items-center justify-between gap-3 border-b border-gray-800 px-3 py-3 text-left last:border-b-0 hover:bg-primary/10"
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-semibold text-white">{product.codigo} - {product.descripcion}</span>
                            <span className="block text-xs text-gray-500">
                              Stock {product.stock}{product.marca ? ` - ${product.marca}` : ""}
                            </span>
                          </span>
                          <span className="shrink-0 font-bold text-primary-light">{money(product.precioVenta)}</span>
                        </button>
                      ))}
                      {filteredDetailProducts.length === 0 && (
                        <div className="px-3 py-4 text-sm text-gray-500">Sin productos encontrados.</div>
                      )}
                    </div>
                  )}
                  {selectedDetailProduct && (
                    <div className="mt-2 rounded-lg border border-gray-700 bg-grafito-900/50 p-3 text-sm">
                      <p className="font-semibold text-white">{selectedDetailProduct.descripcion}</p>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-gray-400">
                        <span>Codigo: {selectedDetailProduct.codigo}</span>
                        <span>Stock: {selectedDetailProduct.stock}</span>
                        <span className="font-bold text-primary-light">{money(selectedDetailProduct.precioVenta)}</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid gap-3 rounded-xl border border-gray-700 bg-grafito-900/40 p-3 sm:grid-cols-2 xl:grid-cols-1">
                  <label className="block">
                    <span className="mb-1 block text-sm text-gray-300">Cantidad</span>
                    <input
                      className="premium-input"
                      inputMode="numeric"
                      value={detailQuantity}
                      onChange={(event) => {
                        const value = event.target.value;
                        if (quantityInputPattern.test(value)) setDetailQuantity(value);
                      }}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-sm text-gray-300">Precio</span>
                    <input
                      className="premium-input text-primary-light"
                      value={selectedDetailProduct ? money(selectedDetailProduct.precioVenta) : "Bs 0,00"}
                      readOnly
                    />
                  </label>
                  <button onClick={addDetailProduct} className="btn-secondary flex h-12 items-center justify-center gap-2 rounded-lg px-4 py-0 sm:col-span-2 xl:col-span-1">
                    <Plus size={18} /> Agregar
                  </button>
                </div>
              </div>

              <div className="mt-5 overflow-x-auto rounded-xl border border-gray-700">
                <table className="w-full text-left">
                  <thead className="bg-grafito-900 text-xs uppercase text-gray-500">
                    <tr>
                      <th className="p-3">Producto</th>
                      <th className="p-3 text-center">Cant.</th>
                      <th className="p-3 text-right">Precio</th>
                      <th className="p-3 text-right">Total linea</th>
                      <th className="p-3"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-800">
                    {detailItems.map((item) => {
                      const product = products.find((entry) => entry.id === item.productoId);
                      return (
                        <tr key={item.id}>
                          <td className="p-3">
                            <p className="font-semibold text-white">{product?.descripcion || "Producto"}</p>
                            <p className="text-xs text-gray-500">{product?.codigo}</p>
                          </td>
                          <td className="p-3 text-center text-gray-300">{item.cantidad}</td>
                          <td className="p-3 text-right text-gray-300">{money(item.precioUnitario)}</td>
                          <td className="p-3 text-right font-bold text-primary-light">{money(item.cantidad * item.precioUnitario)}</td>
                          <td className="p-3 text-right">
                            <button onClick={() => removeDetailProduct(item.id)} className="rounded-lg p-2 text-gray-500 hover:bg-accent/10 hover:text-accent">
                              <Trash2 size={17} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {detailItems.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-8 text-center text-gray-500">Sin productos adicionales.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="mt-5 flex justify-end">
                <div className="w-full max-w-sm rounded-xl border border-gray-700 bg-grafito-900/50 p-4">
                  <div className="flex justify-between text-gray-400">
                    <span>Remachado</span>
                    <span>{money(selectedPrice)}</span>
                  </div>
                  <div className="mt-2 flex justify-between text-gray-400">
                    <span>Productos</span>
                    <span>{money(detailSubtotal)}</span>
                  </div>
                  <div className="mt-4 flex items-center justify-between border-t border-gray-700 pt-3 text-white">
                    <span className="font-medium text-red-300">Descuento</span>
                    <div className="w-32">
                      <input 
                        type="text"
                        inputMode="decimal"
                        value={descuento || ""} 
                        onChange={(e) => setDescuento(Number(e.target.value))} 
                        placeholder="0.00"
                        className="premium-input px-2 py-1 text-right text-red-300 placeholder-red-900/50 focus:border-red-500 focus:ring-red-500" 
                      />
                    </div>
                  </div>
                  <div className="mt-3 flex justify-between border-t border-gray-700 pt-3 text-xl font-black text-white">
                    <span>Total</span>
                    <span className="text-primary-light">{money(detailTotal)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-3 border-t border-gray-700 bg-grafito-900/60 p-4 sm:flex-row sm:justify-end sm:p-5">
              <button onClick={() => setDetailOpen(false)} disabled={saving} className="btn-secondary disabled:opacity-50">Volver</button>
              <button onClick={submitTrabajo} disabled={saving} className="btn-primary flex items-center justify-center gap-2 disabled:opacity-60">
                {saving ? "Registrando..." : "Registrar e imprimir"} <Printer size={18} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Input({
  label,
  value,
  onChange,
  type = "text",
  step,
  inputMode,
}: {
  label: string;
  value: string | number;
  onChange: (value: string) => void;
  type?: string;
  step?: string | number;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-gray-300">{label}</span>
      <input className="premium-input" type={type} step={step} inputMode={inputMode} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (value: string) => void; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-gray-300">{label}</span>
      <select className="premium-input" value={value} onChange={(event) => onChange(event.target.value)}>
        {children}
      </select>
    </label>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-gray-700 bg-grafito-900/50 p-3">
      <p className="text-xs uppercase text-gray-500">{label}</p>
      <p className="mt-1 font-bold text-white">{value}</p>
    </div>
  );
}
