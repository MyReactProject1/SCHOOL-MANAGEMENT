import React, { useState, useMemo } from 'react';
import { Search, ChevronLeft, ChevronRight, ListFilter } from 'lucide-react';
import { usePagination } from '../../hooks/usePagination';
import EmptyState from './EmptyState';

export default function DataTable({
  columns = [],
  data = [],
  searchPlaceholder = 'Search...',
  pageSize = 10,
  showAllByDefault = false,
  allowShowAll = true,
}) {
  const [query, setQuery] = useState('');
  const [showAll, setShowAll] = useState(showAllByDefault);

  const filteredData = useMemo(() => {
    if (!query.trim()) return data;
    const lower = query.trim().toLowerCase();
    return data.filter((row) =>
      columns.some((col) => {
        const val = typeof col.searchValue === 'function'
          ? col.searchValue(row)
          : col.accessor
          ? row[col.accessor]
          : null;
        return val !== null && val !== undefined && String(val).toLowerCase().includes(lower);
      })
    );
  }, [data, query, columns]);

  const { currentPage, setCurrentPage, totalPages, paginatedItems } = usePagination(filteredData, pageSize);
  const displayedItems = showAll ? filteredData : paginatedItems;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="relative max-w-md w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCurrentPage(1);
            }}
            placeholder={searchPlaceholder}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </div>

        <div className="flex items-center gap-3">
          {allowShowAll && filteredData.length > pageSize && (
            <button
              type="button"
              onClick={() => {
                setShowAll((prev) => !prev);
                setCurrentPage(1);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg hover:bg-slate-50 text-slate-700"
            >
              <ListFilter className="w-3.5 h-3.5 text-primary" />
              <span>{showAll ? `Paginate (${pageSize}/page)` : `Show All (${filteredData.length})`}</span>
            </button>
          )}
          <span className="text-xs font-medium text-slate-500">
            {filteredData.length} {filteredData.length === 1 ? 'record' : 'records'}
          </span>
        </div>
      </div>

      {displayedItems.length === 0 ? (
        <EmptyState title="No records found" description="Try adjusting your search or add a new record." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase">
                {columns.map((col, idx) => (
                  <th key={idx} className="py-3 px-4">{col.header}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {displayedItems.map((row, rowIdx) => (
                <tr key={row.id || rowIdx} className="hover:bg-slate-50/80">
                  {columns.map((col, colIdx) => (
                    <td key={colIdx} className="py-3 px-4 text-slate-700">
                      {col.render ? col.render(row, rowIdx) : row[col.accessor]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!showAll && totalPages > 1 && (
        <div className="px-4 py-3 border-t border-slate-200 flex items-center justify-between text-xs text-slate-600">
          <span>
            Page {currentPage} of {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={currentPage === 1}
              onClick={() => setCurrentPage((p) => p - 1)}
              className="p-1.5 rounded border border-slate-300 disabled:opacity-40"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage((p) => p + 1)}
              className="p-1.5 rounded border border-slate-300 disabled:opacity-40"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
