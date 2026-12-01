import { Form, InfiniteScroll, Link, router } from '@inertiajs/react';
import type { InfiniteScrollRef } from '@inertiajs/core';
import type { ReactNode } from 'react';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';

import {
    AlertIcon,
    ChevronLeftIcon,
    CubeIcon,
    GalaxyIcon,
    GridIcon,
    PencilIcon,
    PhotoIcon,
    StarIcon,
    TrashIcon,
} from '@/components/icons';
import Lightbox from '@/components/Lightbox';
import PhotoMasonry from '@/components/PhotoMasonry';
import PhotoUploader from '@/components/PhotoUploader';
import { Button, Field, Input, Modal, Textarea } from '@/components/ui';
import AppLayout from '@/layouts/AppLayout';
import { isProcessing, thumbnailUrl } from '@/lib/photos';
import { useGalleryPhotos } from '@/lib/useGalleryPhotos';
import type { Gallery, Photo } from '@/types';

const PhotoWall = lazy(() => import('@/components/PhotoWall'));
const PhotoGalaxy = lazy(() => import('@/components/PhotoGalaxy'));

type View = 'grid' | 'wall' | 'galaxy';

const VIEWS: View[] = ['grid', 'wall', 'galaxy'];

const VIEW_KEY = 'gallery-view';

type Dialog =
    | { kind: 'edit-gallery' }
    | { kind: 'delete-gallery' }
    | { kind: 'caption'; photo: Photo }
    | { kind: 'delete-photo'; photo: Photo }
    | null;

interface Props {
    gallery: Gallery;
    photos: { data: Photo[]; next_cursor: string | null };
    photo_count: number;
    photo_updates?: Photo[];
}

export default function Show({ gallery, photos: page, photo_count: photoCount, photo_updates: updates }: Props) {
    const [dialog, setDialog] = useState<Dialog>(null);
    const [viewing, setViewing] = useState<number | null>(null);
    const [uploading, setUploading] = useState(false);
    const close = useCallback(() => setDialog(null), []);
    const closeLightbox = useCallback(() => setViewing(null), []);
    const scroll = useRef<InfiniteScrollRef>(null);
    const [view, setView] = useState<View>('grid');
    const [loadingMore, setLoadingMore] = useState(false);

    const photos = page.data;
    const nextCursor = page.next_cursor;
    const { refresh, remove } = useGalleryPhotos(photos, updates);
    const processing = photos.some(isProcessing);

    useEffect(() => {
        if (!processing || uploading) return;

        const timer = setInterval(() => refresh(), 2000);

        return () => clearInterval(timer);
    }, [processing, uploading, refresh]);

    useEffect(() => {
        try {
            const saved = localStorage.getItem(VIEW_KEY) as View | null;
            if (saved && VIEWS.includes(saved)) setView(saved);
        } catch {
            // Without storage, the gallery opens in the grid...
        }
    }, []);

    function chooseView(next: View) {
        setView(next);

        try {
            localStorage.setItem(VIEW_KEY, next);
        } catch {
            // The choice just isn't remembered...
        }
    }

    const loadMore = useCallback(() => {
        if (!nextCursor) return;

        setLoadingMore(true);
        router.reload({
            only: ['photos'],
            data: { cursor: nextCursor },
            preserveUrl: true,
            async: true,
            onFinish: () => setLoadingMore(false),
        });
    }, [nextCursor]);

    useEffect(() => {
        if (viewing === null || viewing < photos.length - 3) return;

        if (view !== 'grid') {
            if (!loadingMore) loadMore();
        } else if (scroll.current?.hasNext()) {
            scroll.current.fetchNext();
        }
    }, [viewing, photos.length, view, loadingMore, loadMore]);

    function setCover(photo: Photo) {
        const coverPhotoId = gallery.cover_photo_id === photo.id ? null : photo.id;

        router.patch(
            `/galleries/${gallery.id}`,
            { cover_photo_id: coverPhotoId },
            { preserveScroll: true, only: ['gallery'] },
        );
    }

    return (
        <AppLayout title={gallery.name}>
            <Link
                href="/galleries"
                className="mb-4 inline-flex items-center gap-1 text-sm font-medium text-zinc-500 hover:text-zinc-900"
            >
                <ChevronLeftIcon className="size-4" />
                All galleries
            </Link>

            <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 max-w-2xl">
                    <h1 className="text-2xl font-semibold tracking-tight break-words">{gallery.name}</h1>
                    {gallery.description && (
                        <p className="mt-2 whitespace-pre-line text-zinc-600">{gallery.description}</p>
                    )}
                    <p className="mt-2 text-sm text-zinc-500">
                        {photoCount === 1 ? '1 photo' : `${photoCount.toLocaleString()} photos`}
                    </p>
                </div>

                <div className="flex gap-2">
                    <Button variant="secondary" onClick={() => setDialog({ kind: 'edit-gallery' })}>
                        <PencilIcon className="size-4" />
                        Edit
                    </Button>
                    <Button variant="secondary" onClick={() => setDialog({ kind: 'delete-gallery' })}>
                        <TrashIcon className="size-4" />
                        Delete
                    </Button>
                </div>
            </div>

            <div className="mb-10">
                <PhotoUploader galleryId={gallery.id} onActiveChange={setUploading} onUploaded={refresh} />
            </div>

            {photos.length > 0 && (
                <div className="mb-4 flex justify-end">
                    <ViewToggle value={view} onChange={chooseView} />
                </div>
            )}

            {photos.length === 0 ? (
                <div className="flex flex-col items-center gap-2 py-16 text-center text-zinc-400">
                    <PhotoIcon className="size-10" />
                    <p className="text-sm">This gallery is empty. Add a few photos above.</p>
                </div>
            ) : view !== 'grid' ? (
                <Suspense fallback={<WallLoading />}>
                    {(() => {
                        const Scene = view === 'wall' ? PhotoWall : PhotoGalaxy;

                        return (
                            <Scene
                                key={view}
                                photos={photos}
                                total={photoCount}
                                viewing={viewing !== null}
                                loadingMore={loadingMore}
                                onOpen={(id) => setViewing(photos.findIndex((photo) => photo.id === id))}
                                onLoadMore={nextCursor ? loadMore : null}
                                onExit={() => chooseView('grid')}
                            />
                        );
                    })()}
                </Suspense>
            ) : (
                <InfiniteScroll
                    ref={scroll}
                    data="photos"
                    onlyNext
                    preserveUrl
                    buffer={800}
                    loading={() => <LoadingMore />}
                >
                    <PhotoMasonry photos={photos}>
                        {(photo, index) => (
                            <PhotoTile
                                key={photo.id}
                                photo={photo}
                                isCover={gallery.cover_photo_id === photo.id}
                                onOpen={() => setViewing(index)}
                                onSetCover={() => setCover(photo)}
                                onEditCaption={() => setDialog({ kind: 'caption', photo })}
                                onDelete={() => setDialog({ kind: 'delete-photo', photo })}
                            />
                        )}
                    </PhotoMasonry>
                </InfiniteScroll>
            )}

            {viewing !== null && (
                <Lightbox photos={photos} index={viewing} onNavigate={setViewing} onClose={closeLightbox} />
            )}

            <Modal open={dialog?.kind === 'edit-gallery'} onClose={close} title="Edit gallery">
                <Form
                    action={`/galleries/${gallery.id}`}
                    method="patch"
                    options={{ preserveScroll: true, only: ['gallery'] }}
                    onSuccess={close}
                    className="flex flex-col gap-4"
                >
                    {({ errors, processing: saving }) => (
                        <>
                            <Field label="Name" error={errors.name}>
                                <Input name="name" defaultValue={gallery.name} required />
                            </Field>
                            <Field label="Description" error={errors.description}>
                                <Textarea name="description" defaultValue={gallery.description ?? ''} />
                            </Field>
                            <DialogActions onCancel={close} submitLabel="Save" disabled={saving} />
                        </>
                    )}
                </Form>
            </Modal>

            <Modal open={dialog?.kind === 'delete-gallery'} onClose={close} title="Delete this gallery?">
                <p className="text-sm text-zinc-600">
                    “{gallery.name}” and all {photoCount.toLocaleString()} of its photos will be permanently deleted.
                </p>
                <Form action={`/galleries/${gallery.id}`} method="delete">
                    {({ processing: deleting }) => (
                        <DialogActions onCancel={close} submitLabel="Delete gallery" disabled={deleting} danger />
                    )}
                </Form>
            </Modal>

            <Modal open={dialog?.kind === 'caption'} onClose={close} title="Edit caption">
                {dialog?.kind === 'caption' && (
                    <Form
                        action={`/galleries/${gallery.id}/photos/${dialog.photo.id}`}
                        method="patch"
                        options={{ preserveScroll: true, only: ['gallery'] }}
                        onSuccess={() => {
                            refresh([dialog.photo.id]);
                            close();
                        }}
                        className="flex flex-col gap-4"
                    >
                        {({ errors, processing: saving }) => (
                            <>
                                <Field label="Caption" error={errors.caption}>
                                    <Textarea
                                        name="caption"
                                        defaultValue={dialog.photo.caption ?? ''}
                                        maxLength={500}
                                        autoFocus
                                    />
                                </Field>
                                <DialogActions onCancel={close} submitLabel="Save caption" disabled={saving} />
                            </>
                        )}
                    </Form>
                )}
            </Modal>

            <Modal open={dialog?.kind === 'delete-photo'} onClose={close} title="Delete this photo?">
                {dialog?.kind === 'delete-photo' && (
                    <>
                        <p className="text-sm text-zinc-600">
                            “{dialog.photo.original_name}” will be permanently deleted.
                        </p>
                        <Form
                            action={`/galleries/${gallery.id}/photos/${dialog.photo.id}`}
                            method="delete"
                            options={{ preserveScroll: true, only: ['gallery', 'photo_count'] }}
                            onSuccess={() => {
                                remove(dialog.photo.id);
                                close();
                            }}
                        >
                            {({ processing: deleting }) => (
                                <DialogActions onCancel={close} submitLabel="Delete photo" disabled={deleting} danger />
                            )}
                        </Form>
                    </>
                )}
            </Modal>
        </AppLayout>
    );
}

function PhotoTile({
    photo,
    isCover,
    onOpen,
    onSetCover,
    onEditCaption,
    onDelete,
}: {
    photo: Photo;
    isCover: boolean;
    onOpen: () => void;
    onSetCover: () => void;
    onEditCaption: () => void;
    onDelete: () => void;
}) {
    const ratio = photo.width && photo.height ? `${photo.width} / ${photo.height}` : undefined;
    const [unreadable, setUnreadable] = useState(false);

    return (
        <li className="group relative overflow-hidden rounded-xl bg-zinc-200 shadow-xs">
            {unreadable ? (
                <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 px-4 text-center text-zinc-500">
                    <PhotoIcon className="size-8" />
                    <span className="max-w-full truncate text-xs">{photo.original_name}</span>
                </div>
            ) : (
                <button type="button" onClick={onOpen} className="block w-full cursor-zoom-in">
                    <img
                        src={thumbnailUrl(photo)}
                        alt={photo.caption ?? photo.original_name}
                        loading="lazy"
                        onError={() => setUnreadable(true)}
                        style={{ aspectRatio: ratio }}
                        className="w-full object-cover transition duration-300 group-hover:brightness-90"
                    />
                </button>
            )}

            {photo.caption && (
                <p className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pt-8 pb-2.5 text-sm text-white">
                    {photo.caption}
                </p>
            )}

            <div className="absolute top-2 left-2 flex gap-1.5">
                {isCover && <Badge>Cover</Badge>}
                {isProcessing(photo) && <Badge>Processing…</Badge>}
                {photo.thumbnail_failed && (
                    <Badge title="The preview couldn't be generated, so the full photo is shown instead.">
                        <AlertIcon className="size-3" />
                        No preview
                    </Badge>
                )}
            </div>

            <div className="absolute top-2 right-2 flex gap-1 opacity-100 transition sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                <TileAction label={isCover ? 'Remove as cover' : 'Set as cover'} onClick={onSetCover}>
                    <StarIcon filled={isCover} className="size-4" />
                </TileAction>
                <TileAction label="Edit caption" onClick={onEditCaption}>
                    <PencilIcon className="size-4" />
                </TileAction>
                <TileAction label="Delete photo" onClick={onDelete}>
                    <TrashIcon className="size-4" />
                </TileAction>
            </div>
        </li>
    );
}

function ViewToggle({ value, onChange }: { value: View; onChange: (view: View) => void }) {
    const options: { view: View; label: string; icon: ReactNode }[] = [
        { view: 'grid', label: 'Grid', icon: <GridIcon className="size-4" /> },
        { view: 'wall', label: '3D wall', icon: <CubeIcon className="size-4" /> },
        { view: 'galaxy', label: 'Color galaxy', icon: <GalaxyIcon className="size-4" /> },
    ];

    return (
        <div role="radiogroup" aria-label="Gallery view" className="inline-flex rounded-lg bg-zinc-100 p-1">
            {options.map((option) => (
                <button
                    key={option.view}
                    type="button"
                    role="radio"
                    aria-checked={value === option.view}
                    onClick={() => onChange(option.view)}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition ${
                        value === option.view ? 'bg-white text-zinc-900 shadow-xs' : 'text-zinc-500 hover:text-zinc-900'
                    }`}
                >
                    {option.icon}
                    {option.label}
                </button>
            ))}
        </div>
    );
}

function WallLoading() {
    return (
        <div
            className="grid h-[72vh] min-h-96 place-items-center rounded-2xl bg-zinc-950"
            role="status"
            aria-label="Loading the 3D view"
        >
            <div className="size-6 animate-spin rounded-full border-2 border-white/20 border-t-white" />
        </div>
    );
}

function LoadingMore() {
    return (
        <div className="flex justify-center py-8" role="status" aria-label="Loading more photos">
            <div className="size-6 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-900" />
        </div>
    );
}

function Badge({ children, title }: { children: ReactNode; title?: string }) {
    return (
        <span
            title={title}
            className="inline-flex items-center gap-1 rounded-full bg-white/90 px-2 py-0.5 text-xs font-medium text-zinc-800 shadow-xs backdrop-blur"
        >
            {children}
        </span>
    );
}

function TileAction({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
    return (
        <button
            type="button"
            title={label}
            aria-label={label}
            onClick={onClick}
            className="grid size-8 place-items-center rounded-full bg-white/90 text-zinc-700 shadow-sm backdrop-blur transition hover:bg-white hover:text-zinc-950"
        >
            {children}
        </button>
    );
}

function DialogActions({
    onCancel,
    submitLabel,
    disabled,
    danger = false,
}: {
    onCancel: () => void;
    submitLabel: string;
    disabled: boolean;
    danger?: boolean;
}) {
    return (
        <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={onCancel}>
                Cancel
            </Button>
            <Button type="submit" variant={danger ? 'danger' : 'primary'} disabled={disabled}>
                {submitLabel}
            </Button>
        </div>
    );
}
