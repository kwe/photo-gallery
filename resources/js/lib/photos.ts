import type { Photo } from '@/types';

export function photoUrl(photo: Pick<Photo, 'id' | 'gallery_id'>): string {
    return `/galleries/${photo.gallery_id}/photos/${photo.id}/file`;
}

export function thumbnailUrl(photo: Pick<Photo, 'id' | 'gallery_id' | 'updated_at'>): string {
    return `/galleries/${photo.gallery_id}/photos/${photo.id}/thumbnail?v=${encodeURIComponent(photo.updated_at)}`;
}

export function isProcessing(photo: Photo): boolean {
    return photo.width === null && !photo.thumbnail_failed;
}

export function formatBytes(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;

    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
