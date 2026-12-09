import type { KeyboardEvent } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';

import SceneFrame, { leaveFullscreen } from '@/components/SceneFrame';
import { createPhotoGalaxy, type Focus, type PhotoGalaxy as Galaxy } from '@/galaxy/scene';
import { thumbnailUrl } from '@/lib/photos';
import type { Photo } from '@/types';

interface Props {
    photos: Photo[];
    total: number;
    viewing: boolean;
    loadingMore: boolean;
    onOpen: (id: number) => void;
    onLoadMore: (() => void) | null;
    onExit: () => void;
}

const swatches: { focus: Exclude<Focus, null>; label: string; color: string }[] = [
    { focus: 0, label: 'Reds', color: '#ef4444' },
    { focus: 30, label: 'Oranges', color: '#f97316' },
    { focus: 52, label: 'Yellows', color: '#eab308' },
    { focus: 120, label: 'Greens', color: '#22c55e' },
    { focus: 175, label: 'Teals', color: '#14b8a6' },
    { focus: 215, label: 'Blues', color: '#3b82f6' },
    { focus: 270, label: 'Purples', color: '#8b5cf6' },
    { focus: 325, label: 'Pinks', color: '#ec4899' },
    { focus: 'neutral', label: 'Greys, whites and blacks', color: 'linear-gradient(135deg, #fafafa, #18181b)' },
];

export default function PhotoGalaxy({ photos, total, viewing, loadingMore, onOpen, onLoadMore, onExit }: Props) {
    const stage = useRef<HTMLDivElement>(null);
    const galaxy = useRef<Galaxy | null>(null);
    const openRef = useRef(onOpen);
    const [unsupported, setUnsupported] = useState(false);
    const [focus, setFocus] = useState<Focus>(null);
    const [hoveredId, setHoveredId] = useState<number | null>(null);

    const colored = useMemo(() => photos.filter((photo) => photo.color !== null), [photos]);
    const hovered = colored.find((photo) => photo.id === hoveredId);

    useEffect(() => {
        openRef.current = onOpen;
    }, [onOpen]);

    useEffect(() => {
        if (!stage.current) return;

        try {
            galaxy.current = createPhotoGalaxy(stage.current, {
                reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
                onOpen: (id) => {
                    leaveFullscreen();
                    openRef.current(id);
                },
                onHover: setHoveredId,
            });
        } catch {
            setUnsupported(true);
        }

        return () => {
            galaxy.current?.dispose();
            galaxy.current = null;
        };
    }, []);

    useEffect(() => {
        galaxy.current?.setPhotos(
            colored.map((photo) => ({
                id: photo.id,
                url: thumbnailUrl(photo),
                width: photo.width,
                height: photo.height,
                color: photo.color!,
            })),
        );
    }, [colored, unsupported]);

    useEffect(() => {
        if (!viewing) galaxy.current?.returnFromPhoto();
    }, [viewing]);

    function choose(next: Focus) {
        const value = next === focus ? null : next;
        setFocus(value);
        galaxy.current?.focus(value);
    }

    function onKeyDown(event: KeyboardEvent) {
        if (viewing) return;

        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            galaxy.current?.orbitBy(event.key === 'ArrowLeft' ? -1 : 1);
        }

        if (event.key === 'Enter') {
            event.preventDefault();
            galaxy.current?.openCentered();
        }

        if (event.key === 'Escape' && focus !== null) choose(null);
    }

    const waiting = photos.length - colored.length;

    return (
        <SceneFrame
            stage={stage}
            roleDescription="color galaxy"
            label="Color galaxy. Photos are placed by their main color: hue around the circle, brighter higher, more colorful further out. Drag or use the arrow keys to orbit, scroll to zoom, and press Enter to open the photo in the middle."
            hint="Hue around the circle · Brighter higher · More colorful further out"
            shown={colored.length}
            total={total}
            loadingMore={loadingMore}
            onLoadMore={onLoadMore}
            unsupported={unsupported}
            onExit={onExit}
            onKeyDown={onKeyDown}
        >
            <div className="absolute top-14 left-4 flex flex-col gap-2">
                <div role="group" aria-label="Show photos by color" className="flex flex-wrap gap-1.5">
                    {swatches.map((swatch) => (
                        <button
                            key={String(swatch.focus)}
                            type="button"
                            title={swatch.label}
                            aria-label={swatch.label}
                            aria-pressed={focus === swatch.focus}
                            onClick={() => choose(swatch.focus)}
                            style={{ background: swatch.color }}
                            className={`size-6 rounded-full ring-2 transition hover:scale-110 ${
                                focus === swatch.focus ? 'ring-white' : 'ring-white/15'
                            }`}
                        />
                    ))}
                </div>

                {waiting > 0 && (
                    <p className="text-xs text-white/50">
                        {waiting === 1 ? '1 photo is' : `${waiting.toLocaleString()} photos are`} still waiting for
                        color analysis.
                    </p>
                )}
            </div>

            {hovered && (
                <div className="pointer-events-none absolute right-4 bottom-16 flex max-w-64 items-center gap-3 rounded-xl bg-zinc-900/85 p-3 text-xs text-white/80 shadow-lg backdrop-blur">
                    <span
                        className="size-8 shrink-0 rounded-md ring-1 ring-white/20"
                        style={{ background: hovered.color! }}
                    />
                    <span className="min-w-0">
                        <span className="block truncate font-medium text-white">
                            {hovered.caption ?? hovered.original_name}
                        </span>
                        <span className="font-mono uppercase">{hovered.color}</span>
                    </span>
                </div>
            )}
        </SceneFrame>
    );
}
