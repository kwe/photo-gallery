import { router } from '@inertiajs/react';
import type { PageProps } from '@inertiajs/core';
import { useCallback, useEffect, useRef } from 'react';

import { isProcessing } from '@/lib/photos';
import type { Photo } from '@/types';

const MAX_WATCHED = 200;

interface PhotoPage {
    data: Photo[];
}

/**
 * Keeps the gallery's loaded photos current without reloading the paginated `photos` prop, which would
 * append page 1 again or, with a reset, drop every later page. Changes are written into the page's own
 * props, so the browser's back button restores them too.
 */
export function useGalleryPhotos(photos: Photo[], updates: Photo[] | undefined) {
    useEffect(() => {
        if (!updates) return;

        editPhotos((current) => withUpdates(current, updates), { photo_updates: undefined });
    }, [updates]);

    const latest = useRef(photos);

    useEffect(() => {
        latest.current = photos;
    }, [photos]);

    const refresh = useCallback((ids: number[] = []) => {
        const shown = latest.current;
        const after = shown.reduce((newest, photo) => Math.max(newest, photo.id), 0);
        const watched = [...ids, ...shown.filter(isProcessing).map((photo) => photo.id)].slice(0, MAX_WATCHED);

        router.reload({
            only: ['photo_updates', 'photo_count'],
            data: { after, ids: watched.join(',') },
            preserveUrl: true,
            async: true,
            showProgress: false,
        });
    }, []);

    const remove = useCallback((id: number) => editPhotos((current) => current.filter((photo) => photo.id !== id)), []);

    return { refresh, remove };
}

function editPhotos(change: (photos: Photo[]) => Photo[], extra: PageProps = {}) {
    router.replace({
        props: (props) => {
            const page = props.photos as PhotoPage;

            return { ...props, ...extra, photos: { ...page, data: change(page.data) } };
        },
        preserveScroll: true,
        preserveState: true,
    });
}

function withUpdates(photos: Photo[], updates: Photo[]): Photo[] {
    const byId = new Map(updates.map((photo) => [photo.id, photo]));
    const known = new Set(photos.map((photo) => photo.id));
    const added = updates.filter((photo) => !known.has(photo.id)).sort((a, b) => b.id - a.id);

    return [...added, ...photos.map((photo) => byId.get(photo.id) ?? photo)];
}
