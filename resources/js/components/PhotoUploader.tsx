import { router } from '@inertiajs/react';
import type { DragEvent } from 'react';
import { useEffect, useRef, useState } from 'react';

import { AlertIcon, CloseIcon, UploadIcon } from '@/components/icons';
import { formatBytes } from '@/lib/photos';

const MAX_BYTES = 20 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp'];

type Status = 'queued' | 'uploading' | 'done' | 'failed';

interface Upload {
    key: string;
    file: File;
    preview: string;
    status: Status;
    progress: number;
    error?: string;
}

export default function PhotoUploader({
    galleryId,
    onActiveChange,
    onUploaded,
}: {
    galleryId: number;
    onActiveChange: (active: boolean) => void;
    onUploaded: () => void;
}) {
    const input = useRef<HTMLInputElement>(null);
    const [dragging, setDragging] = useState(false);
    const [uploads, setUploads] = useState<Upload[]>([]);
    const remaining = uploads.filter((upload) => upload.status === 'queued' || upload.status === 'uploading').length;

    useEffect(() => onActiveChange(remaining > 0), [remaining, onActiveChange]);

    const patch = (key: string, changes: Partial<Upload>) =>
        setUploads((current) => current.map((upload) => (upload.key === key ? { ...upload, ...changes } : upload)));

    const active = useRef<string | null>(null);

    useEffect(() => {
        const next = uploads.find((upload) => upload.status === 'queued');
        if (!next || active.current) return;

        const { key, file } = next;
        active.current = key;
        patch(key, { status: 'uploading' });

        void send(`/galleries/${galleryId}/photos`, file, (progress) => patch(key, { progress })).then((error) => {
            active.current = null;
            patch(key, error ? { status: 'failed', error } : { status: 'done', progress: 100 });

            if (error) return;

            onUploaded();
            setTimeout(() => dismiss(key), 1500);
        });
    }, [uploads, galleryId, onUploaded]);

    function add(files: FileList | null) {
        if (!files) return;

        const added = Array.from(files).map((file): Upload => {
            const problem = checkFile(file);

            return {
                key: `${file.name}-${file.size}-${crypto.randomUUID()}`,
                file,
                preview: URL.createObjectURL(file),
                status: problem ? 'failed' : 'queued',
                progress: 0,
                error: problem ?? undefined,
            };
        });

        setUploads((current) => [...current, ...added]);
    }

    function dismiss(key: string) {
        setUploads((current) => {
            const upload = current.find((item) => item.key === key);
            if (upload) URL.revokeObjectURL(upload.preview);

            return current.filter((item) => item.key !== key);
        });
    }

    function drop(event: DragEvent) {
        event.preventDefault();
        setDragging(false);
        add(event.dataTransfer.files);
    }

    return (
        <section className="flex flex-col gap-3">
            <div
                role="button"
                tabIndex={0}
                onClick={() => input.current?.click()}
                onKeyDown={(event) => (event.key === 'Enter' || event.key === ' ') && input.current?.click()}
                onDragOver={(event) => {
                    event.preventDefault();
                    setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={drop}
                className={`flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition focus-visible:outline-2 focus-visible:outline-zinc-900 ${
                    dragging ? 'border-zinc-900 bg-zinc-100' : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
            >
                <span className="grid size-12 place-items-center rounded-full bg-zinc-100 text-zinc-600">
                    <UploadIcon className="size-6" />
                </span>
                <div>
                    <p className="font-medium text-zinc-900">
                        {dragging ? 'Drop to upload' : 'Drag photos here, or click to choose'}
                    </p>
                    <p className="mt-1 text-sm text-zinc-500">JPEG, PNG, GIF, WebP or BMP, up to 20 MB each.</p>
                </div>
                <input
                    ref={input}
                    type="file"
                    accept={ACCEPTED.join(',')}
                    multiple
                    className="hidden"
                    onChange={(event) => {
                        add(event.target.files);
                        event.target.value = '';
                    }}
                />
            </div>

            {uploads.length > 0 && (
                <div className="rounded-2xl bg-white p-3 shadow-xs ring-1 ring-zinc-200/70">
                    <p className="px-1 pb-2 text-xs font-medium text-zinc-500">
                        {remaining > 0 ? `Uploading ${remaining} of ${uploads.length}…` : 'Uploads finished'}
                    </p>
                    <ul className="flex flex-col gap-1">
                        {uploads.map((upload) => (
                            <UploadRow key={upload.key} upload={upload} onDismiss={() => dismiss(upload.key)} />
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}

function UploadRow({ upload, onDismiss }: { upload: Upload; onDismiss: () => void }) {
    const failed = upload.status === 'failed';

    return (
        <li className="flex items-center gap-3 rounded-lg p-1.5">
            <img src={upload.preview} alt="" className="size-10 shrink-0 rounded-md object-cover" />

            <div className="flex min-w-0 grow flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-medium text-zinc-800">{upload.file.name}</span>
                    <span className="shrink-0 text-xs text-zinc-500">
                        {failed ? '' : upload.status === 'done' ? 'Done' : formatBytes(upload.file.size)}
                    </span>
                </div>

                {failed ? (
                    <p className="flex items-center gap-1 text-xs text-red-600">
                        <AlertIcon className="size-3.5" />
                        {upload.error}
                    </p>
                ) : (
                    <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100">
                        <div
                            className={`h-full rounded-full transition-all ${upload.status === 'done' ? 'bg-emerald-500' : 'bg-zinc-900'}`}
                            style={{ width: `${upload.progress}%` }}
                        />
                    </div>
                )}
            </div>

            {(failed || upload.status === 'done') && (
                <button
                    type="button"
                    onClick={onDismiss}
                    className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                    aria-label="Dismiss"
                >
                    <CloseIcon className="size-4" />
                </button>
            )}
        </li>
    );
}

function checkFile(file: File): string | null {
    if (!ACCEPTED.includes(file.type)) return 'Only JPEG, PNG, GIF, WebP and BMP images are supported.';
    if (file.size > MAX_BYTES) return 'This photo is larger than 20 MB.';

    return null;
}

function send(url: string, file: File, onProgress: (percentage: number) => void): Promise<string | null> {
    return new Promise((resolve) => {
        let error: string | null = null;

        router.post(
            url,
            { photo: file },
            {
                forceFormData: true,
                preserveScroll: true,
                preserveState: true,
                showProgress: false,
                only: ['photo_count'],
                onProgress: (progress) => onProgress(progress?.percentage ?? 0),
                onError: (errors) => {
                    error = errors.photo ?? Object.values(errors)[0] ?? 'Upload failed.';
                },
                onHttpException: (response) => {
                    error = response.status === 413 ? 'This photo is too large.' : 'Upload failed. Please try again.';
                    return false;
                },
                onNetworkError: () => {
                    error = 'Network error. Please try again.';
                    return false;
                },
                onCancel: () => {
                    error = 'Upload cancelled.';
                },
                onFinish: () => resolve(error),
            },
        );
    });
}
