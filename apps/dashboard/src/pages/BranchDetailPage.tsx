import { useState, useEffect, Fragment } from "react";
import { useParams, Link } from "react-router-dom";
import BranchReceiptOverrides from "./settings/BranchReceiptOverrides";
import { api } from "../lib/api";
import { DESK, useRowMore, ViewMore, MoreRow } from "../components/RowMore";
import Pager, { usePageSize } from "../components/Pager";   // A475
import { paginate } from "@zaptill/core/paginate";
import { useWords, usePageLanguage } from '@zaptill/ui/i18n';   // multilingual phase 4
import { OFFICE_COMMON_WORDS } from '@zaptill/core/words/office/common';
import { SETUP_BRANCHES_WORDS } from '@zaptill/core/words/office/setup/branches';

interface Branch {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
  is_main: boolean;
  status: "active" | "inactive";
}

interface StaffMember {
  id: string;
  name: string;
  phone: string | null;
  status: string;
  role_name: string | null;
}

interface StockItem {
  id: string;
  quantity: number;
  low_stock_threshold: number;
  products: {
    name: string;
    categories: { name: string } | null;
  } | null;
}

export default function BranchDetailPage() {
  usePageLanguage();
  const w = useWords(SETUP_BRANCHES_WORDS);
  const c = useWords(OFFICE_COMMON_WORDS);
  const statusWord = (s: string) => (s === 'active' ? c('active') : s === 'inactive' ? c('inactive') : s);   // stored values; their words shown
  const { id } = useParams<{ id: string }>();
  const [branch, setBranch] = useState<Branch | null>(null);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [stock, setStock] = useState<StockItem[]>([]);
  const [tab, setTab] = useState<"staff" | "stock">("staff");
  const [loading, setLoading] = useState(true);
  const moreStaff = useRowMore();
  const moreStock = useRowMore();
  // A475: the staff and the stock in pages (25 / 50 / 100, remembered in this browser); the low-stock count is over every
  // row. Another branch → page 1.
  const [staffPage, setStaffPage] = useState(1);
  const [staffPageSize, setStaffPageSize] = usePageSize("swiftpos.pageSize.branchStaff");
  const [stockPage, setStockPage] = useState(1);
  const [stockPageSize, setStockPageSize] = usePageSize("swiftpos.pageSize.branchStock");
  useEffect(() => { setStaffPage(1); setStockPage(1); }, [id]);
  const staffPaged = paginate(staff, staffPage, staffPageSize);
  useEffect(() => { if (staffPaged.page !== staffPage) setStaffPage(staffPaged.page); }, [staffPaged.page, staffPage]);
  const stockPaged = paginate(stock, stockPage, stockPageSize);
  useEffect(() => { if (stockPaged.page !== stockPage) setStockPage(stockPaged.page); }, [stockPaged.page, stockPage]);

  useEffect(() => {
    async function load() {
      setLoading(true);
      try {
        const [branchData, staffData, stockData] = await Promise.all([
          api.get<Branch>(`/api/branches/${id}`),
          api.get<StaffMember[]>(`/api/branches/${id}/staff`),
          api.get<StockItem[]>(`/api/branches/${id}/stock`),
        ]);
        setBranch(branchData);
        setStaff(staffData);
        setStock(stockData);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id]);

  if (loading) return (
    <div className="flex-1 flex items-center justify-center bg-gray-950">
      <p className="text-gray-500 text-sm">{w('loadingBranch')}</p>
    </div>
  );

  if (!branch) return (
    <div className="flex-1 flex items-center justify-center bg-gray-950">
      <p className="text-gray-500 text-sm">{w('notFound')}</p>
    </div>
  );

  const lowStock = stock.filter(s => s.quantity <= (s.low_stock_threshold ?? 5));

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-gray-950">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3 mb-6">
        <div>
          <Link to="/dashboard/branches" className="text-xs text-gray-500 hover:text-gray-300 transition-colors">
            <span className="inline-block rtl:rotate-180">←</span> {w('title')}
          </Link>
          <div className="flex items-center gap-2 mt-1">
            <h1 className="text-xl font-semibold text-white">{branch.name}</h1>
            {branch.is_main && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-green-500/10 text-green-400 border border-green-500/20">
                {w('main')}
              </span>
            )}
          </div>
          {branch.address && <p className="text-gray-500 text-xs mt-1">📍 {branch.address}</p>}
        </div>
        <span className={`text-xs px-2 py-1 rounded-full ${branch.status === "active" ? "bg-green-500/10 text-green-400" : "bg-gray-800 text-gray-500"}`}>
          {statusWord(branch.status)}
        </span>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-white">{staff.length}</p>
          <p className="text-gray-500 text-xs mt-1">{c('staff')}</p>
        </div>
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 text-center">
          <p className="text-2xl font-bold text-white">{stock.length}</p>
          <p className="text-gray-500 text-xs mt-1">{w('products')}</p>
        </div>
        <div className={`bg-gray-900 border rounded-xl p-4 text-center ${lowStock.length > 0 ? "border-yellow-500/30" : "border-gray-800"}`}>
          <p className={`text-2xl font-bold ${lowStock.length > 0 ? "text-yellow-400" : "text-white"}`}>{lowStock.length}</p>
          <p className="text-gray-500 text-xs mt-1">{w('lowStock')}</p>
        </div>
      </div>

      {/* A139: per-branch receipt/hours overrides */}
      {id && <div className="mb-6"><BranchReceiptOverrides branchId={id} /></div>}

      {/* Tabs */}
      <div className="flex gap-1 mb-4 bg-gray-900 border border-gray-800 rounded-lg p-1 w-fit">
        {(["staff", "stock"] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              tab === t ? "bg-gray-800 text-white" : "text-gray-500 hover:text-gray-300"
            }`}
          >
            {t === "staff" ? w('staffN', { count: staff.length }) : w('stockN', { count: stock.length })}
          </button>
        ))}
      </div>

      {/* Staff tab */}
      {tab === "staff" && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
          {staff.length === 0 ? (
            <div className="p-6 sm:p-10 text-center">
              <p className="text-gray-500 text-sm">{w('noStaff')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-800">
                  <th className="text-start px-4 py-3 text-gray-500 text-xs font-medium">{c('name')}</th>
                  <th className={`text-start px-4 py-3 text-gray-500 text-xs font-medium ${DESK}`}>{w('role')}</th>
                  <th className={`text-start px-4 py-3 text-gray-500 text-xs font-medium ${DESK}`}>{c('phone')}</th>
                  <th className="text-start px-4 py-3 text-gray-500 text-xs font-medium">{c('status')}</th>
                </tr>
              </thead>
              <tbody>
                {staffPaged.items.map(member => (
                  <Fragment key={member.id}>
                  <tr className="border-b border-gray-800/50 hover:bg-gray-800/30 transition-colors">
                    <td className="px-4 py-3 text-white">{member.name}
                      <ViewMore open={moreStaff.isOpen(member.id)} onClick={() => moreStaff.toggle(member.id)} />
                    </td>
                    <td className={`px-4 py-3 ${DESK}`}>
                      <span className="text-xs px-2 py-0.5 rounded bg-gray-800 text-gray-300">
                        {member.role_name ?? "—"}
                      </span>
                    </td>
                    <td className={`px-4 py-3 text-gray-400 ${DESK}`} dir="ltr">{member.phone ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className={`text-xs ${member.status === "active" ? "text-green-400" : "text-gray-500"}`}>
                        {statusWord(member.status)}
                      </span>
                    </td>
                  </tr>
                  <MoreRow open={moreStaff.isOpen(member.id)} colSpan={2} items={[
                    [w('role'), <span className="text-xs px-2 py-0.5 rounded bg-gray-800 text-gray-300">{member.role_name ?? "—"}</span>],
                    [c('phone'), <span dir="ltr">{member.phone ?? "—"}</span>],
                  ]} />
                  </Fragment>
                ))}
              </tbody>
            </table></div>
          )}
          {staff.length > 0 && (
            <Pager paged={staffPaged} noun={w('staffNoun')} onPage={setStaffPage} onSize={n => { setStaffPageSize(n); setStaffPage(1); }} />
          )}
        </div>
      )}

      {/* Stock tab */}
      {tab === "stock" && (
        <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
          {stock.length === 0 ? (
            <div className="p-6 sm:p-10 text-center">
              <p className="text-gray-500 text-sm">{w('noStock')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-800">
                  <th className="text-start px-4 py-3 text-gray-500 text-xs font-medium">{w('product')}</th>
                  <th className={`text-start px-4 py-3 text-gray-500 text-xs font-medium ${DESK}`}>{c('category')}</th>
                  <th className="text-start px-4 py-3 text-gray-500 text-xs font-medium">{c('qty')}</th>
                  <th className={`text-start px-4 py-3 text-gray-500 text-xs font-medium ${DESK}`}>{w('threshold')}</th>
                  <th className={`text-start px-4 py-3 text-gray-500 text-xs font-medium ${DESK}`}>{c('status')}</th>
                </tr>
              </thead>
              <tbody>
                {stockPaged.items.map(item => {
                  const isLow = item.quantity <= item.low_stock_threshold;
                  return (
                    <Fragment key={item.id}>
                    <tr className={`border-b border-gray-800/50 transition-colors ${isLow ? "bg-yellow-500/5" : "hover:bg-gray-800/30"}`}>
                      <td className="px-4 py-3 text-white">{item.products?.name ?? "—"}
                        <ViewMore open={moreStock.isOpen(item.id)} onClick={() => moreStock.toggle(item.id)} />
                      </td>
                      <td className={`px-4 py-3 text-gray-400 ${DESK}`}>{item.products?.categories?.name ?? "—"}</td>
                      <td className="px-4 py-3 text-white font-medium">{item.quantity}</td>
                      <td className={`px-4 py-3 text-gray-400 ${DESK}`}>{item.low_stock_threshold}</td>
                      <td className={`px-4 py-3 ${DESK}`}>
                        {isLow
                          ? <span className="text-xs px-2 py-0.5 rounded bg-yellow-500/10 text-yellow-400 border border-yellow-500/20">{w('lowStock')}</span>
                          : <span className="text-xs text-green-400">{w('ok')}</span>
                        }
                      </td>
                    </tr>
                    <MoreRow open={moreStock.isOpen(item.id)} colSpan={2} items={[
                      [c('category'), item.products?.categories?.name ?? "—"],
                      [w('threshold'), item.low_stock_threshold],
                      [c('status'), isLow
                        ? <span className="text-xs px-2 py-0.5 rounded bg-yellow-500/10 text-yellow-400 border border-yellow-500/20">{w('lowStock')}</span>
                        : <span className="text-xs text-green-400">{w('ok')}</span>],
                    ]} />
                    </Fragment>
                  );
                })}
              </tbody>
            </table></div>
          )}
          {stock.length > 0 && (
            <Pager paged={stockPaged} noun={w('productsNoun')} onPage={setStockPage} onSize={n => { setStockPageSize(n); setStockPage(1); }} />
          )}
        </div>
      )}
    </div>
  );
}
