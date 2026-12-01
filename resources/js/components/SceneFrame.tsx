import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import { useRef } from 'react';

interface Props {
    stage: RefObject<HTMLDivElement | null>;
    roleDescription: string;
    label: string;
    hint: string;
    shown: number;
    total: number;
    loadingMore: boolean;
    onLoadMore: (() => void) | null;
    unsupported: boolean;
    onExit: () => void;
    onKeyDown?: (event: KeyboardEvent) => void;
    children?: ReactNode;
}

/** The frame both 3D views share: the canvas stage, its overlays, full screen, Load more and the no-WebGL fallback. */
export default function SceneFrame({
    stage,
    roleDescription,
    label,
    hint,
    shown,
    total,
    loadingMore,
    onLoadMore,
    unsupported,
    onExit,
    onKeyDown,
    children,
}: Props) {
    const frame = useRef<HTMLDivElement>(null);

    function toggleFullscreen() {
        if (document.fullscreenElement) void document.exitFullscreen();
        else void frame.current?.requestFullscreen();
    }

    if (unsupported) {
        return (
            <div className="flex flex-col items-center gap-3 rounded-2xl bg-zinc-950 px-6 py-16 text-center text-sm text-zinc-300">
                <p>Your browser can't show the {roleDescription}, because WebGL isn't available.</p>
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
                aria-roledescription={roleDescription}
                aria-label={label}
                onKeyDown={onKeyDown}
                className="size-full focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-white/60"
            />

            <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 bg-gradient-to-b from-zinc-950/80 to-transparent p-4 pb-10 text-xs text-white/70">
                <p className="hidden sm:block">{hint}</p>
                <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="pointer-events-auto ml-auto rounded-full bg-white/10 px-3 py-1.5 font-medium text-white backdrop-blur transition hover:bg-white/20"
                >
                    Full screen
                </button>
            </div>

            {children}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-center gap-3 bg-gradient-to-t from-zinc-950/85 to-transparent p-4 pt-10 text-xs text-white/80">
                <span>
                    Showing {shown.toLocaleString()} of {total.toLocaleString()}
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

/** The lightbox lives outside the full-screen element, so a photo opened in full screen would be out of sight. */
export function leaveFullscreen() {
    if (document.fullscreenElement) void document.exitFullscreen();
}
