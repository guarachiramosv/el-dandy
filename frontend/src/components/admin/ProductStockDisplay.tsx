import { useState } from "react";
import { createPortal } from "react-dom";
import { ImageIcon } from "lucide-react";
import type { Product } from "../../types";
import { productImageUrl } from "../../utils/images";
import ImageLightbox from "../ImageLightbox";

const labels = ["CBBA", "SANTA CRUZ 1", "SANTA CRUZ 2"];
function branchLabel(name?: string) {
  const text = name?.trim().replace(/\s+/g, " ").toUpperCase();
  if (text === "COCHABAMBA") return "CBBA";
  if (text === "SANTA CRUZ") return "SANTA CRUZ 1";
  return text || "SIN SUCURSAL";
}

export function branchRows(product: Product) {
  const rows = labels.map((label) => ({ label, stock: 0, shelf: "", state: "" }));
  function add(name: string | undefined, quantity: number, location?: string | null, state = "") {
    const label = branchLabel(name);
    let row = rows.find((r) => r.label === label);
    if (!row) {
      row = { label, stock: 0, shelf: "", state: "" };
      rows.push(row);
    }
    row.stock += quantity;
    row.shelf = [row.shelf, location?.trim()].filter(Boolean).join(", ");
    row.state = state;
  }
  if (product.stockSucursales?.length) {
    for (const branch of product.stockSucursales) {
      const primary = branch.sucursalId === product.sucursalId;
      const state =
        branch.estado && branch.estado !== "ACTIVO" ? branch.estado : branch.activo === false ? "INACTIVO" : "";
      add(
        branch.sucursal?.nombre || (primary ? product.sucursal?.nombre : undefined),
        Number(branch.stock) || 0,
        branch.ubicacion || (primary ? product.ubicacion : null),
        state,
      );
    }
  } else {
    add(product.sucursal?.nombre, Number(product.stock) || 0, product.ubicacion);
  }
  return rows;
}

const grid = "grid min-w-[270px] grid-cols-[1.6fr_1fr_1fr] items-center gap-2 px-2 py-1.5";
export function BranchHeader({ inventory = false }) {
  return (
    <th colSpan={3} className="py-2">
      <div className={grid}>
        <span>Sucursal</span>
        <span>{inventory ? "Estante" : "Stock"}</span>
        <span>{inventory ? "Stock" : "Estante"}</span>
      </div>
    </th>
  );
}

export function BranchStock({ product, inventory = false }: { product: Product; inventory?: boolean }) {
  const rows = branchRows(product);
  const unit = product.unidadVenta === "METRO" ? "m" : "u";
  const quantity = (value: number) => value.toLocaleString("es-BO", { maximumFractionDigits: 3 }) + " " + unit;
  const total = rows.reduce((sum, row) => (row.state ? sum : sum + row.stock), 0);
  return (
    <td colSpan={3} className="divide-y divide-gray-800 text-[13px] tabular-nums">
      {rows.map((row) => {
        const shelf = <span className="break-words text-gray-300">{row.shelf || "—"}</span>;
        const amount = (
          <span
            className={
              "whitespace-nowrap font-bold " +
              (row.state ? "text-amber-300" : row.stock > 0 ? "text-emerald-300" : "text-red-300")
            }
          >
            {quantity(row.stock)}
          </span>
        );
        return (
          <div key={row.label} className={grid}>
            <span className="font-semibold text-gray-200">
              {row.label}
              {row.state && <small className="block text-amber-300">{row.state}</small>}
            </span>
            {inventory ? shelf : amount}
            {inventory ? amount : shelf}
          </div>
        );
      })}
      <div className={grid + " bg-black/25 text-xs font-semibold text-gray-400"}>
        <span title="Suma de existencias activas">Total empresa</span>
        {inventory && <span />}
        <span className="whitespace-nowrap">{quantity(total)}</span>
      </div>
    </td>
  );
}

export function ProductPhotos({ product }: { product: Product }) {
  const [failed, setFailed] = useState<string[]>([]);
  const [opened, setOpened] = useState<string | null>(null);
  const urls = [
    ...new Set(
      [...(product.imagenes || []).map((img) => img.url), product.imagen]
        .map(productImageUrl)
        .filter((url): url is string => !!url && !failed.includes(url)),
    ),
  ];
  if (!urls.length)
    return (
      <div
        className="grid h-20 w-20 place-items-center rounded-lg border border-gray-700 bg-grafito-800 text-gray-400"
        title="Sin imagen disponible"
      >
        <ImageIcon />
      </div>
    );
  const photo = (url: string, index: number) => {
    const size = index ? 90 : 260;
    const thumb = url.startsWith("https://res.cloudinary.com/")
      ? url.replace("/image/upload/", "/image/upload/c_limit,w_" + size + ",h_" + size + ",q_auto,f_auto/")
      : url;
    return (
      <button
        key={url}
        type="button"
        title={"Ver imagen " + (index + 1) + " de " + urls.length}
        onClick={() => setOpened(url)}
        className={
          (index ? "h-7 w-7" : "h-[84px] w-[84px]") +
          " block shrink-0 cursor-zoom-in overflow-hidden rounded-md border border-gray-700 bg-black/20 hover:border-primary"
        }
      >
        <img
          src={thumb}
          loading="lazy"
          decoding="async"
          alt={product.descripcion + " · " + (index + 1)}
          className="h-full w-full object-contain"
          onError={(e) => {
            if (e.currentTarget.getAttribute("src") !== url) e.currentTarget.src = url;
            else setFailed((prev) => [...prev, url]);
          }}
        />
      </button>
    );
  };
  return (
    <div className="w-[84px]">
      {photo(urls[0], 0)}
      {urls.length > 1 && (
        <div className="mt-1 flex gap-1 overflow-x-auto pb-1">
          {urls.slice(1).map((url, j) => photo(url, j + 1))}
        </div>
      )}
      {opened &&
        createPortal(
          <ImageLightbox imageUrl={opened} alt={product.descripcion} onClose={() => setOpened(null)} />,
          document.body,
        )}
    </div>
  );
}
