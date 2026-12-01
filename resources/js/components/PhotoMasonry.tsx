import type { ReactNode } from 'react';
import { useMemo, useSyncExternalStore } from 'react';

import type { Photo } from '@/types';

const breakpoints: [query: string, columns: number][] = [
    ['(min-width: 1024px)', 4],
    ['(min-width: 640px)', 3],
];

/**
 * Places each photo in the shortest column so far. Placement depends only on the photos before it, so
 * appending another page never moves the photos already on screen, unlike CSS columns.
 */
export default function PhotoMasonry({
    photos,
    children,
}: {
    photos: Photo[];
    children: (photo: Photo, index: number) => ReactNode;
}) {
    const count = useColumnCount();

    const columns = useMemo(() => {
        const placed: { photo: Photo; index: number }[][] = Array.from({ length: count }, () => []);
        const heights = Array.from({ length: count }, () => 0);

        photos.forEach((photo, index) => {
            const shortest = heights.indexOf(Math.min(...heights));
            placed[shortest].push({ photo, index });
            heights[shortest] += photo.width && photo.height ? photo.height / photo.width : 1;
        });

        return placed;
    }, [photos, count]);

    return (
        <div className="flex items-start gap-4">
            {columns.map((column, columnIndex) => (
                <ul key={columnIndex} className="flex min-w-0 flex-1 flex-col gap-4">
                    {column.map(({ photo, index }) => children(photo, index))}
                </ul>
            ))}
        </div>
    );
}

function useColumnCount(): number {
    return useSyncExternalStore(subscribe, currentColumnCount, () => 2);
}

function currentColumnCount(): number {
    return breakpoints.find(([query]) => window.matchMedia(query).matches)?.[1] ?? 2;
}

function subscribe(onChange: () => void): () => void {
    const queries = breakpoints.map(([query]) => window.matchMedia(query));
    queries.forEach((query) => query.addEventListener('change', onChange));

    return () => queries.forEach((query) => query.removeEventListener('change', onChange));
}
