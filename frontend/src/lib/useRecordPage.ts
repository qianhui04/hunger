import { useEffect, useState } from 'react';

export function useRecordPage<T>(items: T[], initialPage = 1, resetKey = '', ready = true) {
    const [requestedPage, setPage] = useState(initialPage);
    const total = items.length;
    const page = Math.min(Math.max(1, requestedPage), Math.max(1, Math.ceil(total / 10)));
    useEffect(() => { if (ready && requestedPage !== page) setPage(page); }, [ready, requestedPage, page]);
    const [previousKey, setPreviousKey] = useState(resetKey);
    useEffect(() => {
        if (previousKey !== resetKey) {
            setPreviousKey(resetKey);
            setPage(1);
        }
    }, [resetKey, previousKey]);
    return { page, setPage, total, items: items.slice((page - 1) * 10, page * 10) };
}
