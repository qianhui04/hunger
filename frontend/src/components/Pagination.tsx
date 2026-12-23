
interface PaginationProps {
    currentPage: number;
    totalItems: number;
    pageSize: number;
    onPageChange: (page: number) => void;
    itemLabel?: string;
}

export default function Pagination({
    currentPage,
    totalItems,
    pageSize,
    onPageChange,
    itemLabel = 'items',
}: PaginationProps) {
    const totalPages = Math.ceil(totalItems / pageSize);

    if (totalPages <= 1) return null;

    const startItem = (currentPage - 1) * pageSize + 1;
    const endItem = Math.min(currentPage * pageSize, totalItems);

    // Show a compact range of page numbers
    const getPages = () => {
        const pages = [];
        const start = Math.max(1, currentPage - 2);
        const end = Math.min(totalPages, currentPage + 2);

        for (let i = start; i <= end; i++) {
            pages.push(i);
        }

        return pages;
    };

    return (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="text-sm text-gray-500">
                Showing {startItem}–{endItem} of {totalItems} {itemLabel}
            </p>

            <div className="flex items-center gap-1">
                <button
                    onClick={() => onPageChange(currentPage - 1)}
                    disabled={currentPage === 1}
                    className="px-3 py-2 text-sm border border-gray-200 rounded-lg disabled:opacity-40 hover:bg-gray-50"
                >
                    Previous
                </button>

                {getPages()[0] > 1 && (
                    <>
                        <button
                            onClick={() => onPageChange(1)}
                            className="px-3 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50"
                        >
                            1
                        </button>
                        {getPages()[0] > 2 && (
                            <span className="px-1 text-gray-400">...</span>
                        )}
                    </>
                )}

                {getPages().map((page) => (
                    <button
                        key={page}
                        onClick={() => onPageChange(page)}
                        className={`min-w-9 px-3 py-2 text-sm border rounded-lg ${currentPage === page
                                ? 'bg-[#2E7D32] text-white border-[#2E7D32]'
                                : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                            }`}
                    >
                        {page}
                    </button>
                ))}

                {getPages()[getPages().length - 1] < totalPages && (
                    <>
                        {getPages()[getPages().length - 1] < totalPages - 1 && (
                            <span className="px-1 text-gray-400">...</span>
                        )}
                        <button
                            onClick={() => onPageChange(totalPages)}
                            className="px-3 py-2 text-sm border border-gray-200 rounded-lg hover:bg-gray-50"
                        >
                            {totalPages}
                        </button>
                    </>
                )}

                <button
                    onClick={() => onPageChange(currentPage + 1)}
                    disabled={currentPage === totalPages}
                    className="px-3 py-2 text-sm border border-gray-200 rounded-lg disabled:opacity-40 hover:bg-gray-50"
                >
                    Next
                </button>
            </div>
        </div>
    );
}
