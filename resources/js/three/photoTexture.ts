import { SRGBColorSpace, Texture } from 'three';

const TEXTURE_SIZE = 512;

export interface PhotoTexture {
    texture: Texture;
    dispose: () => void;
}

/**
 * Fetches a photo through the browser's cache and decodes it straight to 512 px on its longest side, so a
 * texture costs about 0.9 MB of GPU memory with mipmaps. Image bitmaps ignore `flipY`, so they're flipped
 * while decoding instead. Resolves to `null` when the image can't be loaded.
 */
export async function loadPhotoTexture(
    url: string,
    landscape: boolean,
    anisotropy: number,
): Promise<PhotoTexture | null> {
    try {
        const response = await fetch(url);
        if (!response.ok) return null;

        const bitmap = await createImageBitmap(await response.blob(), {
            imageOrientation: 'flipY',
            premultiplyAlpha: 'none',
            resizeQuality: 'high',
            ...(landscape ? { resizeWidth: TEXTURE_SIZE } : { resizeHeight: TEXTURE_SIZE }),
        });

        const texture = new Texture(bitmap);
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = anisotropy;
        texture.needsUpdate = true;

        return {
            texture,
            dispose: () => {
                texture.dispose();
                bitmap.close();
            },
        };
    } catch {
        return null;
    }
}
