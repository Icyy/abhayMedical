import { useState } from "react"
import { createPortal } from "react-dom"
import { useForm } from "react-hook-form"
import { X } from "lucide-react"
import { useInventoryStore } from "../store/inventoryStore"
import type { Medicine, MedicinePayload } from "../types/inventory"
import { useToast } from "./toast"

interface QuickAddModalProps {
  initialName?: string
  initialBarcode?: string
  onClose: () => void
  onSuccess: (medicine: Medicine) => void
}

type QuickFormData = {
  name: string
  barcode: string
  packType: string
  unitsPerPack: number
  gstPercent: number
  mrp: number
  stockUnits: number
}

const QuickAddMedicineModal = ({ initialName, initialBarcode, onClose, onSuccess }: QuickAddModalProps) => {
  const addMedicine = useInventoryStore((state) => state.addMedicine)
  const { error: toastError } = useToast()
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { register, handleSubmit, watch } = useForm<QuickFormData>({
    defaultValues: {
      name: initialName || "",
      barcode: initialBarcode || "",
      packType: "strip",
      unitsPerPack: 10,
      gstPercent: 12,
      mrp: 0,
      stockUnits: 1,
    }
  })

  const packType = watch("packType")
  const getPackLabel = () => packType === "bottle" ? "bottle" : packType === "strip" ? "strip" : "pack"

  const onFormSubmit = async (data: QuickFormData) => {
    setIsSubmitting(true)
    try {
      const payload: MedicinePayload = {
        name: data.name,
        barcode: data.barcode.trim() || undefined,
        unit: packType === "bottle" ? "ml" : packType === "strip" ? "tablet" : "unit",
        packType: data.packType,
        unitsPerPack: data.unitsPerPack || 1,
        category: "GENERAL_STORE",
        gstPercent: data.gstPercent,
        mrp: data.mrp,
        batchNumber: `WALKIN-${Date.now()}`,
        manufacturingDate: new Date().toISOString(),
        expiryDate: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
        purchasePrice: 0, 
        stockUnits: (data.stockUnits || 1) * (data.unitsPerPack || 1),
      }

      const newMed = await addMedicine(payload)
      if (newMed) {
        onSuccess(newMed)
      } else {
        onClose() 
      }
    } catch (err: any) {
      toastError(err.message || "Failed to quick-add medicine")
    } finally {
      setIsSubmitting(false)
    }
  }

  // Wrap the entire return statement in createPortal
  return createPortal(
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center z-[9999] p-0 sm:p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-xl w-full sm:max-w-md flex flex-col shadow-2xl max-h-[90dvh]">
        
        <div className="flex justify-between items-center p-4 border-b border-gray-100 bg-gray-50/50 rounded-t-2xl sm:rounded-t-xl shrink-0">
          <h2 className="text-lg font-bold text-gray-900">Quick Add Item</h2>
          <button onClick={onClose} className="bg-white border border-gray-200 text-gray-400 hover:text-gray-800 rounded-full p-1.5 transition-colors">
            <X size={16} strokeWidth={2.5} />
          </button>
        </div>

        <div className="p-5 flex flex-col gap-4 overflow-y-auto">
          <div>
            <label className="text-xs font-bold text-gray-700 block mb-1">Product Name</label>
            <input {...register("name", { required: true })} autoFocus className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-bold focus:border-[#0F4C3A] outline-none shadow-sm" />
          </div>

          <div>
            <label className="text-xs font-bold text-gray-700 block mb-1">Barcode / GTIN (Optional)</label>
            <input {...register("barcode")} inputMode="numeric" placeholder="Scan or type barcode" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-mono focus:border-[#0F4C3A] outline-none shadow-sm" />
            <p className="text-[10px] text-gray-400 mt-1">Saved so the next scan finds this medicine instantly.</p>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">Pack Type</label>
              <select {...register("packType")} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-medium focus:border-[#0F4C3A] outline-none shadow-sm">
                <option value="strip">Strip (Tablets)</option>
                <option value="bottle">Bottle (Syrup)</option>
                <option value="piece">Piece (Loose)</option>
              </select>
            </div>
            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">Units per {getPackLabel()}</label>
              <input type="number" min={1} {...register("unitsPerPack", { valueAsNumber: true })} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-medium focus:border-[#0F4C3A] outline-none shadow-sm" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">MRP per {getPackLabel()} (₹)</label>
              <input type="number" step="0.01" {...register("mrp", { valueAsNumber: true, required: true, min: 0.01 })} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-bold focus:border-[#0F4C3A] outline-none shadow-sm" />
            </div>
            <div>
              <label className="text-xs font-bold text-gray-700 block mb-1">GST %</label>
              <input type="number" step="0.5" {...register("gstPercent", { valueAsNumber: true })} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-medium focus:border-[#0F4C3A] outline-none shadow-sm" />
            </div>
          </div>
          
          <div>
            <label className="text-xs font-bold text-gray-700 block mb-1">Current Stock ({getPackLabel()}s)</label>
            <input type="number" min={0} {...register("stockUnits", { valueAsNumber: true })} className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm font-medium focus:border-[#0F4C3A] outline-none shadow-sm" />
            <p className="text-[10px] text-gray-400 mt-1">Leave as 0 if you are just negative-selling.</p>
          </div>
        </div>

        <div className="p-4 pb-24 sm:pb-4 border-t border-gray-100 bg-gray-50/50 rounded-b-xl shrink-0">
          <button onClick={handleSubmit(onFormSubmit)} disabled={isSubmitting} className="w-full bg-[#0F4C3A] hover:bg-[#0c3b2d] disabled:opacity-50 text-white text-sm font-bold py-3.5 rounded-lg shadow-sm transition-colors">
            {isSubmitting ? "Adding..." : "Save & Add to Cart"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

export default QuickAddMedicineModal