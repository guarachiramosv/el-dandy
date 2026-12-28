import { motion, AnimatePresence } from "framer-motion";
import { Edit, Trash2, Eye, RotateCcw, Plus } from "lucide-react";
import { BranchHeader, BranchStock, ProductPhotos } from "../ProductStockDisplay";
import { Product } from "../../../types";


interface ProductTableProps {
  products: Product[];
  onEdit: (product: Product) => void;
  onDelete: (product: Product) => void;
  onView: (product: Product) => void;
  onAddStock?: (product: Product) => void;
  onRestore?: (product: Product) => void;
}

export default function ProductTable({ products, onEdit, onDelete, onView, onAddStock, onRestore }: ProductTableProps) {
  const getConditionLabel = (condition: string) => condition === "NUEVO" ? "Nuevo" : "Usado";
  const getProductStatus = (product: Product) => product.estado || (product.activo === false ? "INACTIVO" : "ACTIVO");
  const statusStyles = {
    ACTIVO: "bg-green-500/10 text-green-300 border-green-500/25",
    INACTIVO: "bg-gray-500/10 text-gray-300 border-gray-500/25",
    DESCONTINUADO: "bg-amber-500/10 text-amber-300 border-amber-500/25",
  };

  return (
    <div className="glass-panel overflow-hidden flex-1 flex flex-col">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-grafito-800/80 border-b border-gray-700 text-sm uppercase text-gray-400 tracking-wider">
              <th className="px-2 py-3 font-medium">Img</th>
              <th className="px-2 py-3 font-medium">Codigo</th>
              <th className="px-2 py-3 font-medium">Descripcion</th>
              <th className="px-2 py-3 font-medium">Cat. / Marca</th>
              <th className="px-2 py-3 font-medium">Condicion</th>
              <th className="px-2 py-3 font-medium">Estado</th>
              <BranchHeader />
              <th className="px-2 py-3 font-medium">Precio</th>
              <th className="px-2 py-3 font-medium text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800">
            <AnimatePresence>
              {products.map((product) => {
                const estado = getProductStatus(product);

                return (
                  <motion.tr
                    key={product.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="hover:bg-grafito-800/50 transition-colors group"
                  >
                  <td className="px-2 py-3">
                    <ProductPhotos product={product} />
                  </td>
                  <td className="px-2 py-3 font-mono text-sm text-gray-300">
                    <span className="block">{product.codigo}</span>
                    {product.codigoRepuesto && (
                      <span className="mt-1 block text-xs text-gray-500">Rep. {product.codigoRepuesto}</span>
                    )}
                  </td>
                  <td className="min-w-36 px-2 py-3 font-medium text-white">{product.descripcion}</td>
                  <td className="px-2 py-3 text-sm text-gray-400">
                    <span className="block">{product.categoria?.nombre || "Sin categoria"}</span>
                    <span className="text-xs text-gray-500">{product.marca}</span>
                  </td>
                  <td className="px-2 py-3">
                    <span className={`px-2 py-1 text-xs font-semibold rounded-full border ${
                      product.condicion === "NUEVO"
                        ? "bg-primary/10 text-primary border-primary/20"
                        : "bg-orange-500/10 text-orange-400 border-orange-500/20"
                    }`}>
                      {getConditionLabel(product.condicion)}
                    </span>
                  </td>
                  <td className="px-2 py-3">
                    <span className={`px-2 py-1 text-xs font-semibold rounded-full border ${statusStyles[estado]}`}>
                      {estado}
                    </span>
                  </td>
                  <BranchStock product={product} />
                  <td className="px-2 py-3 whitespace-nowrap font-medium text-primary-light">Bs {product.precioVenta.toLocaleString()}</td>
                  <td className="px-2 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button onClick={() => onView(product)} className="p-2 text-gray-400 hover:text-white hover:bg-grafito-600 rounded-lg transition-colors" title="Ver detalle">
                        <Eye size={16} />
                      </button>
                      <button onClick={() => onEdit(product)} className="p-2 text-gray-400 hover:text-white hover:bg-grafito-600 rounded-lg transition-colors" title="Editar">
                        <Edit size={16} />
                      </button>
                      {estado === "ACTIVO" && (
                        <button onClick={() => onAddStock?.(product)} className="p-2 text-gray-400 hover:text-green-300 hover:bg-green-500/10 rounded-lg transition-colors" title="Agregar stock">
                          <Plus size={16} />
                        </button>
                      )}
                      {estado !== "ACTIVO" ? (
                        <button onClick={() => onRestore?.(product)} className="p-2 text-gray-400 hover:text-green-300 hover:bg-green-500/10 rounded-lg transition-colors" title="Restaurar">
                          <RotateCcw size={16} />
                        </button>
                      ) : (
                        <button onClick={() => onDelete(product)} className="p-2 text-gray-400 hover:text-accent hover:bg-accent/10 rounded-lg transition-colors" title="Eliminar con motivo">
                          <Trash2 size={16} />
                        </button>
                      )}
                    </div>
                  </td>
                </motion.tr>
                );
              })}
            </AnimatePresence>
          </tbody>
        </table>

        {products.length === 0 && (
          <div className="p-12 text-center text-gray-500 flex flex-col items-center">
            <p className="text-lg">No se encontraron productos</p>
          </div>
        )}
      </div>
    </div>
  );
}
