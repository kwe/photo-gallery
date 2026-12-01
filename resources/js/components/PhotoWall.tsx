import type { KeyboardEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import SceneFrame, { leaveFullscreen } from '@/components/SceneFrame';
import { thumbnailUrl } from '@/lib/photos';
import type { Photo } from '@/types';
import { createPhotoWall, type PhotoWall as Wall } from '@/wall/scene';

interface Props {
    photos: Photo[];
    total: number;
    viewing: boolean;
    loadingMore: boolean;
    onOpen: (id: number) => void;
    onLoadMore: (() => void) | null;
    onExit: () => void;
}

export default function PhotoWall({ photos, total, viewing, loadingMore, onOpen, onLoadMore, onExit }: Props) {
    const stage = useRef<HTMLDivElement>(null);
    const wall = useRef<Wall | null>(null);
    const openRef = useRef(onOpen);
    const [unsupported, setUnsupported] = useState(false);

    useEffect(() => {
        openRef.current = onOpen;
    }, [onOpen]);

    useEffect(() => {
        if (!stage.current) return;

        try {
            wall.current = createPhotoWall(stage.current, {
                reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
                onOpen: (id) => {
                    leaveFullscreen();
                    openRef.current(id);
                },
            });
        } catch {
            setUnsupported(true);
        }

        return () => {
            wall.current?.dispose();
            wall.current = null;
        };
    }, []);

    useEffect(() => {
        wall.current?.setPhotos(
            photos.map((photo) => ({
                id: photo.id,
                url: thumbnailUrl(photo),
                width: photo.width,
                height: photo.height,
            })),
        );
    }, [photos, unsupported]);

    useEffect(() => {
        if (!viewing) wall.current?.returnFromPhoto();
    }, [viewing]);

    function onKeyDown(event: KeyboardEvent) {
        if (viewing) return;

        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            wall.current?.rotateBy(event.key === 'ArrowLeft' ? -1 : 1);
        }

        if (event.key === 'Enter') {
            event.preventDefault();
            wall.current?.openCentered();
        }
    }

    return (
        <SceneFrame
            stage={stage}
            roleDescription="3D photo wall"
            label="Photo wall. Drag or use the arrow keys to look around, scroll to zoom, and press Enter to open the photo in the middle."
            hint="Drag to look around · Scroll to zoom · Click a photo to open it"
            shown={photos.length}
            total={total}
            loadingMore={loadingMore}
            onLoadMore={onLoadMore}
            unsupported={unsupported}
            onExit={onExit}
            onKeyDown={onKeyDown}
        />
    );
}
