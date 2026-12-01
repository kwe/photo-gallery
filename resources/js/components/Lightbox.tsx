import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';

import { ChevronLeftIcon, ChevronRightIcon, CloseIcon } from '@/components/icons';
import { photoUrl } from '@/lib/photos';
import type { Photo } from '@/types';

export default function Lightbox({
    photos,
    index,
    onNavigate,
    onClose,
}: {
    photos: Photo[];
    index: number;
    onNavigate: (index: number) => void;
    onClose: () => void;
}) {
    const photo = photos[index];
    const [loadedId, setLoadedId] = useState<number | null>(null);
    const hasPrevious = index > 0;
    const hasNext = index < photos.length - 1;

    useEffect(() => {
        function onKey(event: KeyboardEvent) {
            if (event.key === 'Escape') onClose();
            if (event.key === 'ArrowLeft' && hasPrevious) onNavigate(index - 1);
            if (event.key === 'ArrowRight' && hasNext) onNavigate(index + 1);
        }

        document.addEventListener('keydown', onKey);
        document.body.style.overflow = 'hidden';

        return () => {
            document.removeEventListener('keydown', onKey);
            document.body.style.overflow = '';
        };
    }, [index, hasPrevious, hasNext, onNavigate, onClose]);

    useEffect(() => {
        for (const neighbour of [photos[index - 1], photos[index + 1]]) {
            if (neighbour) new Image().src = photoUrl(neighbour);
        }
    }, [photos, index]);

    if (!photo) return null;

    return (
        <div
            role="dialog"
            aria-modal
            aria-label={photo.caption ?? photo.original_name}
            className="fixed inset-0 z-50 flex flex-col bg-zinc-950/95 text-white"
            onClick={onClose}
        >
            <div className="flex items-center justify-between px-4 py-3 text-sm text-white/70">
                <span>
                    {index + 1} / {photos.length}
                </span>
                <button
                    type="button"
                    onClick={onClose}
                    className="rounded-full p-2 transition hover:bg-white/10 hover:text-white"
                    aria-label="Close"
                >
                    <CloseIcon className="size-5" />
                </button>
            </div>

            <div className="relative flex min-h-0 grow items-center justify-center px-4 sm:px-16">
                {loadedId !== photo.id && (
                    <div className="absolute size-8 animate-spin rounded-full border-2 border-white/20 border-t-white" />
                )}

                <img
                    key={photo.id}
                    src={photoUrl(photo)}
                    alt={photo.caption ?? photo.original_name}
                    onLoad={() => setLoadedId(photo.id)}
                    onClick={(event) => event.stopPropagation()}
                    className={`max-h-full max-w-full rounded-lg object-contain shadow-2xl transition-opacity duration-300 ${
                        loadedId === photo.id ? 'opacity-100' : 'opacity-0'
                    }`}
                />

                {hasPrevious && (
                    <NavButton side="left" onClick={() => onNavigate(index - 1)} label="Previous photo">
                        <ChevronLeftIcon className="size-6" />
                    </NavButton>
                )}
                {hasNext && (
                    <NavButton side="right" onClick={() => onNavigate(index + 1)} label="Next photo">
                        <ChevronRightIcon className="size-6" />
                    </NavButton>
                )}
            </div>

            <p
                className="min-h-14 px-6 py-4 text-center text-sm text-white/80"
                onClick={(event) => event.stopPropagation()}
            >
                {photo.caption}
            </p>
        </div>
    );
}

function NavButton({
    side,
    onClick,
    label,
    children,
}: {
    side: 'left' | 'right';
    onClick: () => void;
    label: string;
    children: ReactNode;
}) {
    return (
        <button
            type="button"
            aria-label={label}
            onClick={(event) => {
                event.stopPropagation();
                onClick();
            }}
            className={`absolute top-1/2 -translate-y-1/2 rounded-full bg-white/10 p-3 backdrop-blur transition hover:bg-white/20 ${
                side === 'left' ? 'left-2 sm:left-4' : 'right-2 sm:right-4'
            }`}
        >
            {children}
        </button>
    );
}
