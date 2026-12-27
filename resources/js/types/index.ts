export interface User {
    id: number;
    name: string;
    email: string;
}

export interface Photo {
    id: number;
    gallery_id: number;
    original_name: string;
    caption: string | null;
    width: number | null;
    height: number | null;
    size: number;
    color: string | null;
    thumbnail_failed: boolean;
    created_at: string;
    updated_at: string;
}

export interface Gallery {
    id: number;
    name: string;
    description: string | null;
    cover_photo_id: number | null;
    created_at: string;
}

declare module '@inertiajs/core' {
    export interface InertiaConfig {
        sharedPageProps: {
            name: string;
            status: string | null;
            auth: { user: User | null };
        };
        flashDataType: {
            toast?: string;
        };
    }
}
