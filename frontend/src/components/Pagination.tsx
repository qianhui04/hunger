import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationProps {
    currentPage: number;
    totalItems: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    itemLabel?: string;
}

export default function Pagination({ currentPage, totalItems, pageSize, onPageChange, itemLabel = 'items' }: PaginationProps) {
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const page = Math.min(Math.max(1, currentPage), totalPages);
    const [draft, setDraft] = useState(String(page));
    useEffect(() => setDraft(String(page)), [page, totalPages]);
    const commit = () => {
        const value = Number(draft);
        const next = draft.trim() && Number.isInteger(value) ? Math.min(totalPages, Math.max(1, value)) : page;
        setDraft(String(next));
        if (next !== page) onPageChange(next);
    };
    if (totalPages <= 1) return null;
    return (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
            <span>Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalItems)} of {totalItems} {itemLabel}</span>
            <div className="flex items-center gap-2">
                <button type="button" aria-label="Previous page" disabled={page === 1} onClick={() => onPageChange(page - 1)} className="p-1.5 border border-gray-200 rounded-md hover:bg-green-50 disabled:opacity-40"><ChevronLeft size={16} /></button>
                <label className="flex items-center gap-1 !text-xs font-normal text-gray-500">Page
                    <input aria-label="Page number" inputMode="numeric" value={draft} onChange={e => setDraft(e.target.value)} onBlur={commit} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} className="w-10 h-7 !text-xs !font-bold rounded-md border border-gray-200 text-center text-gray-700 focus:outline-none focus:ring-1 focus:ring-[#2E7D32]" />
                </label>
                <span>of {totalPages}</span>
                <button type="button" aria-label="Next page" disabled={page === totalPages} onClick={() => onPageChange(page + 1)} className="p-1.5 border border-gray-200 rounded-md hover:bg-green-50 disabled:opacity-40"><ChevronRight size={16} /></button>
            </div>
        </div>
    );
}
