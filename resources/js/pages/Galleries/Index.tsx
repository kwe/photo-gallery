import { Form, Link } from '@inertiajs/react';
import type { PointerEvent } from 'react';
import { useState } from 'react';

import { PhotoIcon, PlusIcon } from '@/components/icons';
import { Button, Field, Input, Modal, Textarea } from '@/components/ui';
import AppLayout from '@/layouts/AppLayout';
import { thumbnailUrl } from '@/lib/photos';
import type { Gallery, Photo } from '@/types';

interface GallerySummary extends Gallery {
    cover_photo: Photo | null;
    photos: Photo[];
    photos_count: number;
}

export default function Index({ galleries }: { galleries: GallerySummary[] }) {
    const [creating, setCreating] = useState(false);

    return (
        <AppLayout title="Your galleries">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-semibold tracking-tight">Your galleries</h1>
                    <p className="mt-1 text-sm text-zinc-500">
                        {galleries.length === 1 ? '1 gallery' : `${galleries.length} galleries`}, visible only to you.
                    </p>
                </div>

                <Button onClick={() => setCreating(true)}>
                    <PlusIcon className="size-4" />
                    New gallery
                </Button>
            </div>

            {galleries.length === 0 ? (
                <EmptyState onCreate={() => setCreating(true)} />
            ) : (
                <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {galleries.map((gallery) => (
                        <li key={gallery.id}>
                            <GalleryCard gallery={gallery} />
                        </li>
                    ))}
                </ul>
            )}

            <Modal open={creating} onClose={() => setCreating(false)} title="New gallery">
                <Form action="/galleries" method="post" className="flex flex-col gap-4">
                    {({ errors, processing }) => (
                        <>
                            <Field label="Name" error={errors.name}>
                                <Input name="name" placeholder="Summer in Lisbon" autoFocus required />
                            </Field>

                            <Field label="Description" error={errors.description}>
                                <Textarea name="description" placeholder="Optional" />
                            </Field>

                            <div className="flex justify-end gap-2">
                                <Button variant="ghost" onClick={() => setCreating(false)}>
                                    Cancel
                                </Button>
                                <Button type="submit" disabled={processing}>
                                    Create gallery
                                </Button>
                            </div>
                        </>
                    )}
                </Form>
            </Modal>
        </AppLayout>
    );
}

function GalleryCard({ gallery }: { gallery: GallerySummary }) {
    const cover = gallery.cover_photo ?? gallery.photos[0];

    return (
        <Link
            href={`/galleries/${gallery.id}`}
            prefetch
            onPointerMove={tilt}
            onPointerLeave={untilt}
            className="tilt-card group block overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-zinc-200/70 hover:-translate-y-0.5 hover:shadow-lg"
        >
            <div className="aspect-[4/3] overflow-hidden bg-zinc-100">
                {cover ? (
                    <img
                        src={thumbnailUrl(cover)}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover transition duration-500 group-hover:scale-105"
                    />
                ) : (
                    <div className="grid size-full place-items-center text-zinc-300">
                        <PhotoIcon className="size-12" />
                    </div>
                )}
            </div>

            <div className="flex flex-col gap-1 p-4">
                <h2 className="truncate font-medium text-zinc-900">{gallery.name}</h2>
                <p className="text-sm text-zinc-500">
                    {gallery.photos_count === 1 ? '1 photo' : `${gallery.photos_count} photos`}
                </p>
            </div>
        </Link>
    );
}

const MAX_TILT = 8;
const TILT_PROPERTIES = ['--tilt-x', '--tilt-y', '--glare-x', '--glare-y'];

function tilt(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse') return;

    const card = event.currentTarget;
    const bounds = card.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;

    card.style.setProperty('--tilt-x', `${(0.5 - y) * MAX_TILT}deg`);
    card.style.setProperty('--tilt-y', `${(x - 0.5) * MAX_TILT}deg`);
    card.style.setProperty('--glare-x', `${x * 100}%`);
    card.style.setProperty('--glare-y', `${y * 100}%`);
}

function untilt(event: PointerEvent<HTMLElement>) {
    for (const property of TILT_PROPERTIES) event.currentTarget.style.removeProperty(property);
}

function EmptyState({ onCreate }: { onCreate: () => void }) {
    return (
        <div className="flex flex-col items-center gap-4 rounded-2xl border-2 border-dashed border-zinc-200 px-6 py-20 text-center">
            <span className="grid size-14 place-items-center rounded-2xl bg-zinc-100 text-zinc-400">
                <PhotoIcon className="size-7" />
            </span>
            <div>
                <h2 className="font-medium">No galleries yet</h2>
                <p className="mt-1 text-sm text-zinc-500">Create your first gallery, then drop some photos in.</p>
            </div>
            <Button onClick={onCreate}>
                <PlusIcon className="size-4" />
                New gallery
            </Button>
        </div>
    );
}
