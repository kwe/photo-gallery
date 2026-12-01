import { Head, Link, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';

import { PhotoIcon } from '@/components/icons';

export default function AuthLayout({
    title,
    description,
    children,
}: {
    title: string;
    description: string;
    children: ReactNode;
}) {
    const { name } = usePage().props;

    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-50 px-4 py-12">
            <Head title={title} />

            <Link href="/" className="mb-8 flex items-center gap-2 font-semibold tracking-tight text-zinc-900">
                <span className="grid size-9 place-items-center rounded-xl bg-zinc-900 text-white">
                    <PhotoIcon className="size-5" />
                </span>
                {name}
            </Link>

            <div className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-sm ring-1 ring-zinc-200/70">
                <div className="mb-6 flex flex-col gap-1">
                    <h1 className="text-xl font-semibold text-zinc-900">{title}</h1>
                    <p className="text-sm text-zinc-500">{description}</p>
                </div>
                {children}
            </div>
        </div>
    );
}
