import { Response } from "express";
import prisma from "../prisma";
import { AuthRequest } from "../middlewares/authMiddleware";

export const getDashboardStats = async (req: AuthRequest, res: Response) => {
  try {
    const today = new Date();
    const startOfDay = new Date(today.setHours(0, 0, 0, 0));
    const endOfDay = new Date(today.setHours(23, 59, 59, 999));
    const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
    const in30Days = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const [
      totalMedicines,
      todayRevenue,
      monthRevenue,
      totalCustomers,
      pendingPrescriptions,
      expiringBatches,
    ] = await Promise.all([
      prisma.medicine.count(),
      prisma.prescription.aggregate({
        where: { status: "PAID", date: { gte: startOfDay, lte: endOfDay } },
        _sum: { total: true },
      }),
      prisma.prescription.aggregate({
        where: { status: "PAID", date: { gte: startOfMonth } },
        _sum: { total: true },
      }),
      prisma.customer.count(),
      prisma.prescription.count({ where: { status: "PENDING" } }),
      prisma.medicineBatch.count({
        where: { expiryDate: { lte: in30Days }, stockUnits: { gt: 0 } },
      }),
    ]);

    // Compute low/critical by aggregating batch stock per medicine
    const medicinesWithStock = await prisma.medicine.findMany({
      include: {
        batches: { where: { stockUnits: { gt: 0 } } },
      },
    });

    const LOW_THRESHOLD = 10;
    let lowStockCount = 0;
    let criticalCount = 0;

    medicinesWithStock.forEach((med) => {
      const totalStock = med.batches.reduce((sum, b) => sum + b.stockUnits, 0);
      if (totalStock === 0) criticalCount++;
      else if (totalStock < LOW_THRESHOLD * med.unitsPerPack) lowStockCount++;
    });

    res.json({
      totalMedicines,
      lowStockCount,
      criticalCount,
      expiringCount: expiringBatches,
      todayRevenue: todayRevenue._sum.total || 0,
      monthRevenue: monthRevenue._sum.total || 0,
      totalCustomers,
      pendingPrescriptions,
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to fetch dashboard stats" });
  }
};

export const getSalesReport = async (req: AuthRequest, res: Response) => {
  try {
    const month = parseInt(req.query.month as string) || new Date().getMonth() + 1;
    const year = parseInt(req.query.year as string) || new Date().getFullYear();

    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59);

    const [prescriptions, dailyRevenue] = await Promise.all([
      prisma.prescription.findMany({
        where: {
          date: { gte: startDate, lte: endDate },
        },
        include: {
          customer: true,
          items: { include: { medicine: true } },
        },
        orderBy: { date: "desc" },
      }),
      prisma.prescription.groupBy({
        by: ["date"],
        where: {
          date: { gte: startDate, lte: endDate },
        },
        _sum: { total: true },
        _count: { id: true },
      }),
    ]);

    const totalRevenue = prescriptions.reduce(
      (sum: number, p: any) => sum + (p.total || 0),
      0,
    );
    // gstAmount is stored at sale time as GST on the purchase/cost price of
    // the medicines sold (not on MRP), so this is the monthly GST payable.
    const totalGst = prescriptions.reduce(
      (sum: number, p: any) => sum + (p.gstAmount || 0),
      0,
    );

    // 1. UPDATE: Add packType and unitsPerPack to the TypeScript type
    const medicineRevenue: Record<
      string,
      { name: string; quantity: number; revenue: number; packType?: string; unitsPerPack?: number }
    > = {};
    
    prescriptions.forEach((p: any) => {
      p.items.forEach((item: any) => {
        const name = item.medicine?.name || "Unknown";
        const price = item.pricePerUnit || item.price || 0; 
        
        // 2. UPDATE: Extract pack properties from the included medicine model
        const packType = item.medicine?.packType || "unit";
        const unitsPerPack = item.medicine?.unitsPerPack || 1;

        if (!medicineRevenue[name]) {
          // 3. UPDATE: Initialize with the new properties
          medicineRevenue[name] = { name, quantity: 0, revenue: 0, packType, unitsPerPack };
        }
        medicineRevenue[name].quantity += item.quantity;
        medicineRevenue[name].revenue += price * item.quantity
      });
    });

    const topMedicines = Object.values(medicineRevenue)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 10);

    res.json({
      month,
      year,
      totalRevenue,
      totalGst,
      prescriptionCount: prescriptions.length,
      dailyRevenue,
      topMedicines,
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to generate sales report" });
  }
};

export const getPurchaseReport = async (req: AuthRequest, res: Response) => {
  try {
    const month =
      parseInt(req.query.month as string) || new Date().getMonth() + 1;
    const year = parseInt(req.query.year as string) || new Date().getFullYear();
    const startDate = new Date(year, month - 1, 1);
    const endDate = new Date(year, month, 0, 23, 59, 59);

    const orders = await prisma.purchaseOrder.findMany({
      where: {
        orderDate: { gte: startDate, lte: endDate },
      },
      include: {
        supplier: true,
        items: true,
      },
      orderBy: { orderDate: "desc" },
    });

    const totalSpend = orders.reduce(
      (sum: number, o: any) => sum + o.totalCost,
      0,
    );

    const supplierSpend: Record<
      string,
      { name: string; orders: number; spend: number }
    > = {};
    orders.forEach((o: any) => {
      const name = o.supplier?.name || "Unknown";
      if (!supplierSpend[name]) {
        supplierSpend[name] = { name, orders: 0, spend: 0 };
      }
      supplierSpend[name].orders += 1;
      supplierSpend[name].spend += o.totalCost;
    });

    res.json({
      month,
      year,
      totalSpend,
      orderCount: orders.length,
      orders,
      supplierBreakdown: Object.values(supplierSpend).sort(
        (a, b) => b.spend - a.spend,
      ),
    });
  } catch (error) {
    res.status(500).json({ error: "Failed to generate purchase report" });
  }
};
