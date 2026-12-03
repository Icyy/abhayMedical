"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.deletePrescription = exports.updatePrescriptionStatus = exports.addPrescription = exports.getPrescriptions = void 0;
const prisma_1 = __importDefault(require("../prisma"));
const query_1 = require("../utils/query");
const getPrescriptions = async (req, res) => {
    try {
        const page = parseInt((0, query_1.qs)(req.query.page)) || 1;
        const limit = parseInt((0, query_1.qs)(req.query.limit)) || 10;
        const search = (0, query_1.qs)(req.query.search);
        const status = (0, query_1.qs)(req.query.status);
        const where = {};
        if (search) {
            where.customer = {
                name: { contains: search, mode: "insensitive" },
            };
        }
        if (status) {
            where.status = status;
        }
        const [prescriptions, total] = await Promise.all([
            prisma_1.default.prescription.findMany({
                where,
                include: {
                    customer: true,
                    items: { include: { medicine: true } },
                },
                orderBy: { date: "desc" },
                skip: (page - 1) * limit,
                take: limit,
            }),
            prisma_1.default.prescription.count({ where }),
        ]);
        res.json({
            prescriptions,
            total,
            page,
            totalPages: Math.ceil(total / limit),
            hasMore: page * limit < total,
        });
    }
    catch (error) {
        res.status(500).json({ error: "Failed to fetch prescriptions" });
    }
};
exports.getPrescriptions = getPrescriptions;
const addPrescription = async (req, res) => {
    try {
        const { customerPhone, customerName, doctorName, notes, discount, items } = req.body;
        // Validate stock across batches
        for (const item of items) {
            const batches = await prisma_1.default.medicineBatch.findMany({
                where: { medicineId: item.medicineId, stockUnits: { gt: 0 } },
                orderBy: { expiryDate: "asc" },
            });
            const totalStock = batches.reduce((sum, b) => sum + b.stockUnits, 0);
            if (totalStock < item.quantity) {
                const medicine = await prisma_1.default.medicine.findUnique({
                    where: { id: item.medicineId },
                });
                return res.status(400).json({
                    error: `Insufficient stock for ${medicine?.name}. Available: ${totalStock} units, Requested: ${item.quantity}`,
                });
            }
        }
        // Find or create customer - walk-in if no phone provided
        let customer;
        if (customerPhone && customerPhone.trim()) {
            customer = await prisma_1.default.customer.findUnique({
                where: { phoneNumber: customerPhone },
            });
            if (!customer) {
                customer = await prisma_1.default.customer.create({
                    data: {
                        name: customerName || "Walk-in Customer",
                        phoneNumber: customerPhone,
                        email: "",
                        notes: "",
                    },
                });
            }
        }
        else {
            // Walk-in sale - find or create generic walk-in customer
            customer = await prisma_1.default.customer.findUnique({
                where: { phoneNumber: "0000000000" },
            });
            if (!customer) {
                customer = await prisma_1.default.customer.create({
                    data: {
                        name: "Walk-in Customer",
                        phoneNumber: "0000000000",
                        email: "",
                        notes: "Generic walk-in customer for sales without customer details",
                    },
                });
            }
        }
        // Calculate totals.
        // The final price charged to the customer is always the MRP (less any
        // discount). GST is never added on top of MRP - it is calculated on the
        // purchase/cost price of the medicines sold and tracked separately for
        // the monthly GST report.
        let subTotal = 0;
        let gstAmount = 0;
        const discountPercent = Number(discount) || 0;
        const stockDeductions = [];
        const allocatedByBatch = new Map();
        for (const item of items) {
            const medicine = await prisma_1.default.medicine.findUnique({
                where: { id: item.medicineId },
            });
            if (!medicine)
                continue;
            const lineTotal = (item.price || 0) * item.quantity; // item.price not item.pricePerUnit
            subTotal += lineTotal;
            // FIFO cost of goods sold for this line. Batches are consumed oldest
            // expiry first, matching the stock deduction applied after the sale.
            const batches = await prisma_1.default.medicineBatch.findMany({
                where: { medicineId: item.medicineId, stockUnits: { gt: 0 } },
                orderBy: { expiryDate: "asc" },
            });
            const unitsPerPack = medicine.unitsPerPack || 1;
            let remaining = item.quantity;
            let lineCost = 0;
            for (const batch of batches) {
                if (remaining <= 0)
                    break;
                const alreadyAllocated = allocatedByBatch.get(batch.id) || 0;
                const available = batch.stockUnits - alreadyAllocated;
                if (available <= 0)
                    continue;
                const deduct = Math.min(available, remaining);
                // purchasePrice is stored per pack, so convert it to a per-base-unit
                // cost before applying it to the quantity being sold.
                lineCost += (batch.purchasePrice / unitsPerPack) * deduct;
                allocatedByBatch.set(batch.id, alreadyAllocated + deduct);
                stockDeductions.push({ batchId: batch.id, quantity: deduct });
                remaining -= deduct;
            }
            gstAmount += lineCost * ((medicine.gstPercent || 0) / 100);
        }
        const round2 = (value) => Math.round(value * 100) / 100;
        gstAmount = round2(gstAmount);
        const discountedSubTotal = subTotal - (subTotal * discountPercent) / 100;
        // MRP (after discount) is the final price - GST on cost is not added here.
        const total = round2(discountedSubTotal);
        const prescription = await prisma_1.default.prescription.create({
            data: {
                customerId: customer.id,
                doctorName,
                notes,
                discount: discountPercent,
                subTotal,
                gstAmount,
                total,
                items: {
                    create: items.map((item) => ({
                        medicineId: item.medicineId,
                        quantity: item.quantity,
                        pricePerUnit: item.price,
                        gstPercent: item.gstPercent || 0,
                        sellAsPackOf: item.sellAsPackOf || 1,
                    })),
                },
            },
            include: {
                customer: true,
                items: { include: { medicine: true } },
            },
        });
        // Apply the FIFO stock deductions calculated above
        for (const deduction of stockDeductions) {
            await prisma_1.default.medicineBatch.update({
                where: { id: deduction.batchId },
                data: { stockUnits: { decrement: deduction.quantity } },
            });
        }
        res.status(201).json(prescription);
    }
    catch (error) {
        console.error(error);
        res.status(500).json({ error: "Failed to create prescription" });
    }
};
exports.addPrescription = addPrescription;
const updatePrescriptionStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;
        if (typeof id !== "string") {
            return res.status(400).json({ error: "Invalid customer ID format" });
        }
        const prescription = await prisma_1.default.prescription.update({
            where: { id },
            data: { status },
            include: {
                customer: true,
                items: { include: { medicine: true } },
            },
        });
        if (status === "PAID") {
            const pointsEarned = Math.floor(prescription.total / 100);
            await prisma_1.default.customer.update({
                where: { id: prescription.customerId },
                data: {
                    loyaltyPoints: { increment: pointsEarned },
                    totalSpend: { increment: prescription.total },
                },
            });
        }
        res.json(prescription);
    }
    catch (error) {
        res.status(500).json({ error: "Failed to update prescription status" });
    }
};
exports.updatePrescriptionStatus = updatePrescriptionStatus;
const deletePrescription = async (req, res) => {
    try {
        const { id } = req.params;
        if (typeof id !== "string") {
            return res.status(400).json({ error: "Invalid customer ID format" });
        }
        await prisma_1.default.prescriptionItem.deleteMany({
            where: { prescriptionId: id },
        });
        await prisma_1.default.prescription.delete({ where: { id } });
        res.json({ message: "Prescription deleted successfully" });
    }
    catch (error) {
        res.status(500).json({ error: "Failed to delete prescription" });
    }
};
exports.deletePrescription = deletePrescription;
