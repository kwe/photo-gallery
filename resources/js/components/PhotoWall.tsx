import type { KeyboardEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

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
    const frame = useRef<HTMLDivElement>(null);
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
                    // The lightbox lives outside the full-screen element, so it would open out of sight...
                    if (document.fullscreenElement) void document.exitFullscreen();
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

    function toggleFullscreen() {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void frame.current?.requestFullscreen();
    }

    if (unsupported) {
        return (
            <div className="flex flex-col items-center gap-3 rounded-2xl bg-zinc-950 px-6 py-16 text-center text-sm text-zinc-300">
                <p>Your browser can't show the 3D wall, because WebGL isn't available.</p>
                <button
                    type="button"
                    onClick={onExit}
                    className="rounded-full bg-white px-4 py-2 font-medium text-zinc-900"
                >
                    Back to the grid
                </button>
            </div>
        );
    }

    return (
        <div ref={frame} className="relative h-[72vh] min-h-96 overflow-hidden rounded-2xl bg-zinc-950 shadow-lg">
            <div
                ref={stage}
                tabIndex={0}
                role="application"
                aria-roledescription="3D photo wall"
                aria-label="Photo wall. Drag or use the arrow keys to look around, scroll to zoom, and press Enter to open the photo in the middle."
                onKeyDown={onKeyDown}
                className="size-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white/60"
            />

            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 bg-gradient-to-b from-zinc-950/80 to-transparent p-4 pb-10 text-xs text-white/70">
                <p className="hidden sm:block">Drag to look around · Scroll to zoom · Click a photo to open it</p>
                <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="pointer-events-auto ml-auto rounded-full bg-white/10 px-3 py-1.5 font-medium text-white backdrop-blur transition hover:bg-white/20"
                >
                    Full screen
                </button>
            </div>

            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-3 bg-gradient-to-t from-zinc-950/85 to-transparent p-4 pt-10 text-xs text-white/80">
                <span>
                    Showing {photos.length.toLocaleString()} of {total.toLocaleString()}
                </span>
                {onLoadMore && (
                    <button
                        type="button"
                        onClick={onLoadMore}
                        disabled={loadingMore}
                        className="pointer-events-auto rounded-full bg-white px-3 py-1.5 font-medium text-zinc-900 transition hover:bg-zinc-200 disabled:opacity-60"
                    >
                        {loadingMore ? 'Loading…' : 'Load more'}
                    </button>
                )}
            </div>
        </div>
    );
}
