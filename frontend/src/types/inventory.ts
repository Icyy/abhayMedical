export interface MedicineBatch {
  id: string
  medicineId: string
  batchNumber: string
  manufacturingDate: string
  expiryDate: string
  purchasePrice: number
  stockUnits: number
  supplierId: string | null
  createdAt: string
}

export interface Medicine {
  id: string
  name: string
  barcode?: string | null
  unit: string
  packType: string
  unitsPerPack: number
  category: 'ALLOPATHIC' | 'AYURVEDIC' | 'HOMEOPATHIC' | 'VETERINARY' | 'SURGICAL' | 'COSMETIC' | 'PERSONAL_CARE' | 'FOOD_SUPPLEMENT' | 'BABY_CARE' | 'GENERAL_STORE' | 'OTHER'
  gstPercent: number
  mrp: number
  stock: number
  status: 'OK' | 'LOW' | 'CRITICAL'
  batches: MedicineBatch[]
  nearestExpiryDate: string | null
  expiringBatches: number
}

export type MedicinePayload = Omit<Medicine, 'id' | 'stock' | 'status' | 'batches' | 'nearestExpiryDate' | 'expiringBatches'> & {
  batchNumber?: string
  manufacturingDate?: string
  expiryDate?: string
  purchasePrice?: number
  stockUnits?: number
}