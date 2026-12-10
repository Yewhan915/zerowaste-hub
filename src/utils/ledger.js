// Sales ledger helpers. Each order line becomes one `sales` document holding the
// platform commission and the vendor's net amount. firestore.rules checks every value
// against the order and the stock item, within a 1 sen tolerance.
import { DEFAULT_COMMISSION_RATE } from './businessModel';

export function round2(x) {
  return Math.round((Number(x) + Number.EPSILON) * 100) / 100;
}

export function saleId(orderId, lineIndex) {
  return `${orderId}_${lineIndex}`;
}

export function commissionSplit(lineTotal, rate) {
  const commissionAmount = round2(lineTotal * rate);
  return { commissionAmount, netAmount: round2(lineTotal - commissionAmount) };
}

// settings/platform may not exist yet; the rules use the same 15% fallback.
export function resolveCommissionRate(settings) {
  const r = settings?.commissionRate;
  return typeof r === 'number' && r >= 0 && r <= 0.5 ? r : DEFAULT_COMMISSION_RATE;
}

// lines: the order's items; stock: inventory data keyed by inventoryId (read in the
// checkout transaction). Returns [{ id, data }]; the caller adds createdAt.
export function buildSaleLines({ orderId, hostMarketId, lines, stock, rate, status = 'pending', seed = false }) {
  return lines.map((line, i) => {
    const item = stock[line.inventoryId] || {};
    const lineTotal = round2(line.qty * line.discountedPrice);
    return {
      id: saleId(orderId, i),
      data: {
        orderId,
        lineIndex: i,
        inventoryId: line.inventoryId,
        vendorId: item.vendorId,
        vendorName: item.vendorName || '',
        hostMarketId,
        name: item.name ?? line.name,
        category: item.category || '',
        qty: line.qty,
        unitPrice: line.discountedPrice,
        approvedPrice: line.approvedPrice,
        discountPercentage: line.discountPercentage,
        lineTotal,
        commissionRate: rate,
        ...commissionSplit(lineTotal, rate),
        status,
        seed,
      },
    };
  });
}
