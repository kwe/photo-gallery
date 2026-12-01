import { Head, Link, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

import laravel from '../../images/laravel.svg';
import sky from '../../images/sky.webp';

interface Props {
    laravelVersion: string;
}

const docs = 'https://laravel.com/rust/docs';

export default function Welcome({ laravelVersion }: Props) {
    const { auth, name } = usePage().props;

    return (
        <>
            <Head title="Welcome" />
            <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-white text-[#706f6c]">
                <Terrain />

                <main className="relative flex flex-col items-center gap-6 px-6 text-center">
                    <h1 className="font-serif text-5xl text-zinc-900 sm:text-6xl">{name}</h1>
                    <p className="max-w-md text-zinc-600">
                        Keep your photos in private galleries. Drop them in, caption them, and flip through them full
                        screen.
                    </p>

                    <nav className="flex gap-3">
                        {auth.user ? (
                            <Link
                                href="/galleries"
                                className="rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-zinc-700"
                            >
                                Your galleries
                            </Link>
                        ) : (
                            <>
                                <Link
                                    href="/register"
                                    className="rounded-full bg-zinc-900 px-5 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-zinc-700"
                                >
                                    Get started
                                </Link>
                                <Link
                                    href="/login"
                                    className="rounded-full bg-white px-5 py-2.5 text-sm font-medium text-zinc-900 shadow-sm ring-1 ring-zinc-200 transition hover:bg-zinc-50"
                                >
                                    Log in
                                </Link>
                            </>
                        )}
                    </nav>
                </main>

                <footer className="absolute inset-x-0 bottom-6 flex items-center justify-center gap-4">
                    <img
                        src={laravel}
                        alt="Laravel"
                        title={`Laravel for Rust v${laravelVersion}`}
                        className="h-6 w-auto opacity-65"
                    />
                    <a
                        href={docs}
                        target="_blank"
                        className="font-medium text-zinc-450 underline decoration-zinc-500/30 underline-offset-4 transition hover:decoration-zinc-500 text-[11px]"
                    >
                        Documentation
                    </a>
                </footer>
            </div>
        </>
    );
}

/** Draws the WebGPU terrain, keeping the sky image for browsers without WebGPU. */
function Terrain() {
    const canvas = useRef<HTMLCanvasElement>(null);
    const [rendering, setRendering] = useState(false);

    useEffect(() => {
        let stop: (() => void) | undefined;
        let cancelled = false;

        import('../welcome/terrain')
            .then(({ renderTerrain }) => renderTerrain(canvas.current!))
            .then((dispose) => {
                if (cancelled) return dispose();
                stop = dispose;
                setRendering(true);
            })
            .catch(() => undefined);

        return () => {
            cancelled = true;
            stop?.();
        };
    }, []);

    return (
        <>
            {!rendering && (
                <div
                    className="absolute inset-0 bg-cover bg-top bg-no-repeat opacity-20"
                    style={{ backgroundImage: `url(${sky})` }}
                />
            )}
            <canvas ref={canvas} aria-hidden className="pointer-events-none absolute inset-0 size-full" />
        </>
    );
}
