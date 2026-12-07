// Sales figures every overview reads (routes/reports.ts GET /sales and /products). Owned by the finance area; the other
// report routes, the shifts list and D.expectedCash are in finance.cjs.
const { r2 } = require('./util.cjs');
module.exports = (r, D) => {
  // getDateRange: from/to are local dates (YYYY-MM-DD), the whole of each day; none = today.
  const inRange = (q) => { const from = q.from || D.ymd(D.now); const to = q.to || from;
    return (o) => { const d = D.ymd(new Date(o.created_at)); return d >= from && d <= to; }; };
  const completed = (q) => D.inBranch(D.orders, q).filter((o) => o.status === 'completed' && inRange(q)(o));
  D.sales = { inRange, completed };

  r('GET', '/api/reports/sales', ({ q }) => {
    const o = completed(q);
    const totalRevenue = r2(o.reduce((a, x) => a + x.total - Math.min(Math.max(x.refunded_amount || 0, 0), x.total), 0)); const totalOrders = o.length;   // kept after refunds (sumOrderTax)
    const methods = {}; o.forEach((x) => x.payments.forEach((p) => { methods[p.method] = r2((methods[p.method] || 0) + p.amount); }));
    const daily = {}; o.forEach((x) => { const d = D.ymd(new Date(x.created_at)); daily[d] = (daily[d] || 0) + x.total; });
    const br = {}; o.forEach((x) => { const b = br[x.branch_id] ||= { name: D.branches.find((y) => y.id === x.branch_id).name, revenue: 0, orders: 0 }; b.revenue += x.total; b.orders++; });
    return {
      summary: { totalRevenue, totalOrders, avgOrderValue: totalOrders ? totalRevenue / totalOrders : 0,
        totalDiscount: o.reduce((a, x) => a + x.discount_amount, 0), totalVat: r2(o.reduce((a, x) => a + x.vat_amount * (x.total ? (x.total - Math.min(x.refunded_amount || 0, x.total)) / x.total : 1), 0)) },
      paymentMethods: methods,
      dailySeries: Object.entries(daily).map(([date, revenue]) => ({ date, revenue })),
      branchBreakdown: Object.entries(br).map(([branch_id, v]) => ({ branch_id, ...v })),
      orders: o.map(({ items, ...x }) => ({ ...x, refunded_amount: x.refunded_amount || 0, refunded_at: x.refunded_at || null, branches: { name: D.branches.find((y) => y.id === x.branch_id).name } })),
    };
  });

  r('GET', '/api/reports/products', ({ q }) => {
    const m = {};
    completed(q).forEach((o) => o.items.forEach((it) => { const v = m[it.product_id] ||= { name: it.product_name, category: it.category_name || '', qty: 0, revenue: 0 };
      v.qty += it.quantity; v.revenue += it.subtotal; }));
    return { products: Object.entries(m).map(([product_id, v]) => ({ product_id, ...v, qty: r2(v.qty) })).sort((a, b) => b.revenue - a.revenue) };
  });

  // The shifts list (GET /api/shifts) and D.expectedCash live in finance.cjs with the rest of the drawers' figures.
};
