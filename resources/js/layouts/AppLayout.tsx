import { Head, Link, router, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';

import { PhotoIcon } from '@/components/icons';

export default function AppLayout({ title, children }: { title: string; children: ReactNode }) {
    const { auth, name } = usePage().props;

    return (
        <div className="min-h-screen bg-zinc-50 text-zinc-900">
            <Head title={title} />

            <header className="sticky top-0 z-30 border-b border-zinc-200/70 bg-white/80 backdrop-blur">
                <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
                    <Link href="/galleries" className="flex items-center gap-2 font-semibold tracking-tight">
                        <span className="grid size-8 place-items-center rounded-lg bg-zinc-900 text-white">
                            <PhotoIcon className="size-4.5" />
                        </span>
                        {name}
                    </Link>

                    {auth.user && (
                        <div className="flex items-center gap-3 text-sm">
                            <span className="hidden text-zinc-500 sm:inline">{auth.user.name}</span>
                            <Link
                                href="/logout"
                                method="delete"
                                as="button"
                                className="rounded-lg px-3 py-1.5 font-medium text-zinc-600 transition hover:bg-zinc-100 hover:text-zinc-900"
                            >
                                Log out
                            </Link>
                        </div>
                    )}
                </div>
            </header>

            <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">{children}</main>

            <Toast />
        </div>
    );
}

function Toast() {
    const { toast: initial } = usePage().flash;
    const [visible, setVisible] = useState<string | null>(null);

    useEffect(() => {
        let timer: ReturnType<typeof setTimeout> | undefined;

        const show = (toast: unknown) => {
            if (typeof toast !== 'string') return;

            setVisible(toast);
            clearTimeout(timer);
            timer = setTimeout(() => setVisible(null), 3000);
        };

        show(initial);
        const stop = router.on('flash', (event) => show(event.detail.flash.toast));

        return () => {
            stop();
            clearTimeout(timer);
        };
    }, []);

    if (!visible) return null;

    return (
        <div
            role="status"
            className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-zinc-900 px-4 py-2 text-sm font-medium text-white shadow-lg"
        >
            {visible}
        </div>
    );
}
