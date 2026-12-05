import { Router } from 'express'
import { getMedicines, getMedicineByBarcode, addMedicine, updateMedicine, deleteMedicine, reduceStock, addBatch } from '../controllers/medicineController'
import { authenticate, authorizeRoles } from '../middlewares/authMiddleware'


const router = Router()

// all routes require authentication
router.get('/', authenticate, getMedicines)
router.get('/barcode/:barcode', authenticate, getMedicineByBarcode)
router.post('/', authenticate, authorizeRoles('OWNER', 'ADMIN', 'EMPLOYEE'), addMedicine)
router.put('/:id', authenticate, authorizeRoles('OWNER', 'ADMIN'), updateMedicine)
router.delete('/:id', authenticate, authorizeRoles('OWNER', 'ADMIN'), deleteMedicine)
router.patch('/:id/reduce-stock', authenticate, reduceStock)
router.post('/:id/batches', authenticate, addBatch)

export default router