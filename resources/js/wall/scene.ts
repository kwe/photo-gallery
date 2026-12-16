import {
    AmbientLight,
    Color,
    Group,
    MathUtils,
    Mesh,
    MeshStandardMaterial,
    PerspectiveCamera,
    PlaneGeometry,
    PointLight,
    Raycaster,
    Scene,
    SRGBColorSpace,
    Texture,
    Vector2,
    WebGLRenderer,
} from 'three';

export interface WallPhoto {
    id: number;
    url: string;
    width: number | null;
    height: number | null;
}

export interface PhotoWall {
    setPhotos(photos: WallPhoto[]): void;
    rotateBy(steps: number): void;
    openCentered(): void;
    returnFromPhoto(): void;
    dispose(): void;
}

interface Options {
    reducedMotion: boolean;
    onOpen: (id: number) => void;
}

interface Tile {
    photo: WallPhoto;
    mesh: Mesh<PlaneGeometry, MeshStandardMaterial>;
    width: number;
    target: { angle: number; y: number };
    angle: number;
    y: number;
    lift: number;
    scale: number;
    opacity: number;
    bitmap?: ImageBitmap;
    entering: boolean;
    disposed: boolean;
}

const ROW_HEIGHT = 1.6;
const GAP = 0.14;
const MIN_RADIUS = 6;
const TEXTURE_SIZE = 512;
const FOV = { min: 28, max: 80, initial: 62 };
const MAX_PITCH = 0.35;
const BACKGROUND = new Color('#09090b');
const PLACEHOLDER = new Color('#27272a');

/** Builds the curved photo wall inside `container`. Throws when the browser has no WebGL. */
export function createPhotoWall(container: HTMLElement, { reducedMotion, onOpen }: Options): PhotoWall {
    const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.domElement.className = 'block size-full touch-none outline-none';
    container.append(renderer.domElement);

    const scene = new Scene();
    scene.background = BACKGROUND;

    const camera = new PerspectiveCamera(FOV.initial, 1, 0.1, 100);
    camera.rotation.order = 'YXZ';

    const wall = new Group();
    scene.add(wall);

    // An ambient intensity of π renders a matte material at its texture's own colours...
    scene.add(new AmbientLight(0xffffff, Math.PI));
    const glint = new PointLight(0xffffff, 0, 12, 1.4);
    scene.add(glint);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const raycaster = new Raycaster();
    const pointer = new Vector2(2, 2);
    const tiles = new Map<number, Tile>();

    const view = {
        yaw: 0,
        yawTarget: 0,
        velocity: 0,
        pitch: 0,
        pitchTarget: 0,
        fov: FOV.initial,
        fovTarget: FOV.initial,
    };
    let radius = MIN_RADIUS;
    let radiusTarget = MIN_RADIUS;
    let hovered: Tile | null = null;
    let hoverUv = new Vector2(0.5, 0.5);
    let flight: { tile: Tile; opened: boolean; returnTo: { pitch: number; fov: number } } | null = null;
    let drag: { x: number; y: number; startX: number; startY: number; startedAt: number } | null = null;
    let firstLayout = true;

    function setPhotos(photos: WallPhoto[]) {
        const ids = new Set(photos.map((photo) => photo.id));

        for (const [id, tile] of tiles) {
            if (!ids.has(id)) removeTile(tile);
        }

        const newestShown = Math.max(0, ...tiles.keys());
        let uploaded: Tile | null = null;

        for (const photo of photos) {
            const tile = tiles.get(photo.id);

            if (!tile) {
                const added = addTile(photo, !firstLayout);
                tiles.set(photo.id, added);
                if (!firstLayout && photo.id > newestShown && (!uploaded || photo.id > uploaded.photo.id))
                    uploaded = added;
            } else if (tile.photo.url !== photo.url || tile.photo.width !== photo.width) {
                tile.photo = photo;
                resize(tile);
                void loadTexture(tile);
            }
        }

        layout(photos.map((photo) => tiles.get(photo.id)!));
        firstLayout = false;

        if (uploaded && !flight) turnTo(uploaded);
    }

    /** Turns the wall to face a photo that was just uploaded, so it can be seen dropping into place. */
    function turnTo(tile: Tile) {
        view.velocity = 0;
        view.yawTarget = view.yaw + angleDelta(view.yaw, tile.target.angle);
        view.pitchTarget = MathUtils.clamp(Math.atan2(tile.target.y, radiusTarget), -MAX_PITCH, MAX_PITCH);

        if (reducedMotion) Object.assign(view, { yaw: view.yawTarget, pitch: view.pitchTarget });
    }

    function addTile(photo: WallPhoto, dropIn: boolean): Tile {
        const material = new MeshStandardMaterial({
            color: PLACEHOLDER,
            roughness: 0.55,
            metalness: 0,
            transparent: true,
            opacity: 0,
        });
        const mesh = new Mesh(new PlaneGeometry(1, 1), material);
        wall.add(mesh);

        const tile: Tile = {
            photo,
            mesh,
            width: 0,
            target: { angle: 0, y: 0 },
            angle: 0,
            y: 0,
            lift: 0,
            scale: dropIn ? 0.6 : 1,
            opacity: 0,
            entering: true,
            disposed: false,
        };
        mesh.userData.tile = tile;
        resize(tile);
        void loadTexture(tile);

        return tile;
    }

    function resize(tile: Tile) {
        const { width, height } = tile.photo;
        const ratio = width && height ? MathUtils.clamp(width / height, 0.5, 2.5) : 1.5;

        tile.width = ROW_HEIGHT * ratio;
        tile.mesh.geometry.dispose();
        tile.mesh.geometry = new PlaneGeometry(tile.width, ROW_HEIGHT);
    }

    async function loadTexture(tile: Tile) {
        const url = tile.photo.url;

        try {
            const response = await fetch(url);
            if (!response.ok) return;

            const blob = await response.blob();
            const landscape = (tile.photo.width ?? 1) >= (tile.photo.height ?? 1);
            const bitmap = await createImageBitmap(blob, {
                imageOrientation: 'flipY',
                premultiplyAlpha: 'none',
                resizeQuality: 'high',
                ...(landscape ? { resizeWidth: TEXTURE_SIZE } : { resizeHeight: TEXTURE_SIZE }),
            });

            if (tile.disposed || tile.photo.url !== url) {
                bitmap.close();
                return;
            }

            const texture = new Texture(bitmap);
            texture.colorSpace = SRGBColorSpace;
            texture.anisotropy = maxAnisotropy;
            texture.needsUpdate = true;

            tile.mesh.material.map?.dispose();
            tile.bitmap?.close();
            tile.bitmap = bitmap;
            tile.mesh.material.map = texture;
            tile.mesh.material.color.set(0xffffff);
            tile.mesh.material.needsUpdate = true;
        } catch {
            // The tile keeps its placeholder colour when an image can't be loaded...
        }
    }

    function removeTile(tile: Tile) {
        tile.disposed = true;
        wall.remove(tile.mesh);
        tile.mesh.geometry.dispose();
        tile.mesh.material.map?.dispose();
        tile.mesh.material.dispose();
        tile.bitmap?.close();
        tiles.delete(tile.photo.id);

        if (hovered === tile) hovered = null;
    }

    /** Lays the photos out in up to three rows around the inside of a cylinder, centred in front of the camera. */
    function layout(ordered: Tile[]) {
        const rowCount = ordered.length <= 8 ? 1 : ordered.length <= 30 ? 2 : 3;
        const rows: Tile[][] = Array.from({ length: rowCount }, () => []);
        const lengths = Array.from({ length: rowCount }, () => 0);

        for (const tile of ordered) {
            const shortest = lengths.indexOf(Math.min(...lengths));
            rows[shortest].push(tile);
            lengths[shortest] += tile.width + GAP;
        }

        radiusTarget = Math.max(MIN_RADIUS, Math.max(...lengths) / (Math.PI * 2));

        rows.forEach((row, index) => {
            const y = ((rowCount - 1) / 2 - index) * (ROW_HEIGHT + GAP);
            let along = -(lengths[index] - GAP) / 2;

            for (const tile of row) {
                tile.target = { angle: (along + tile.width / 2) / radiusTarget, y };
                along += tile.width + GAP;
            }
        });

        const settle = firstLayout || reducedMotion;
        if (settle) radius = radiusTarget;
        if (firstLayout) view.fov = view.fovTarget = [44, 54, 62][rowCount - 1];

        for (const tile of ordered) {
            if (settle || tile.entering) {
                tile.angle = tile.target.angle;
                tile.y = settle ? tile.target.y : tile.target.y + 2.5;
            }

            tile.entering = false;
        }
    }

    function rotateBy(steps: number) {
        const step = (ROW_HEIGHT * 1.5 + GAP) / radius;
        view.velocity = 0;
        view.yawTarget = view.yaw + steps * step;
        if (reducedMotion) view.yaw = view.yawTarget;
    }

    function openCentered() {
        const centreY = Math.tan(view.pitch) * radius;
        const offCentre = (tile: Tile) =>
            Math.abs(angleDelta(view.yaw, tile.target.angle)) * radius + Math.abs(tile.target.y - centreY);

        const nearest = [...tiles.values()].sort((a, b) => offCentre(a) - offCentre(b))[0];
        if (nearest) flyTo(nearest);
    }

    function flyTo(tile: Tile) {
        view.velocity = 0;
        flight = { tile, opened: false, returnTo: { pitch: view.pitchTarget, fov: view.fovTarget } };
        view.yawTarget = view.yaw + angleDelta(view.yaw, tile.target.angle);
        view.pitchTarget = MathUtils.clamp(Math.atan2(tile.target.y, radius), -MAX_PITCH, MAX_PITCH);
        view.fovTarget = MathUtils.clamp(
            MathUtils.radToDeg(2 * Math.atan(ROW_HEIGHT / (0.6 * 2 * radius))),
            FOV.min,
            FOV.max,
        );

        if (reducedMotion) {
            Object.assign(view, { yaw: view.yawTarget, pitch: view.pitchTarget, fov: view.fovTarget });
        }
    }

    function returnFromPhoto() {
        if (!flight) return;

        view.pitchTarget = flight.returnTo.pitch;
        view.fovTarget = flight.returnTo.fov;
        flight = null;

        if (reducedMotion) Object.assign(view, { pitch: view.pitchTarget, fov: view.fovTarget });
    }

    function tileAt(clientX: number, clientY: number): { tile: Tile; uv: Vector2 } | null {
        const bounds = renderer.domElement.getBoundingClientRect();
        pointer.set(
            ((clientX - bounds.left) / bounds.width) * 2 - 1,
            -((clientY - bounds.top) / bounds.height) * 2 + 1,
        );
        raycaster.setFromCamera(pointer, camera);

        const hit = raycaster.intersectObjects(wall.children, false)[0];
        const tile = hit?.object.userData.tile as Tile | undefined;

        return tile && hit.uv ? { tile, uv: hit.uv.clone() } : null;
    }

    function onPointerDown(event: PointerEvent) {
        renderer.domElement.setPointerCapture(event.pointerId);
        drag = {
            x: event.clientX,
            y: event.clientY,
            startX: event.clientX,
            startY: event.clientY,
            startedAt: performance.now(),
        };
        view.velocity = 0;
        flight = null;
    }

    function onPointerMove(event: PointerEvent) {
        if (drag) {
            const scale = view.fov / FOV.initial;
            const dx = event.clientX - drag.x;
            const dy = event.clientY - drag.y;

            view.velocity = -dx * 0.0045 * scale;
            view.yaw += view.velocity;
            view.yawTarget = view.yaw;
            view.pitch = view.pitchTarget = MathUtils.clamp(view.pitch + dy * 0.003 * scale, -MAX_PITCH, MAX_PITCH);
            drag.x = event.clientX;
            drag.y = event.clientY;
            return;
        }

        const hit = tileAt(event.clientX, event.clientY);
        hovered = hit?.tile ?? null;
        if (hit) hoverUv = hit.uv;
        renderer.domElement.style.cursor = hovered ? 'pointer' : 'grab';
    }

    function onPointerUp(event: PointerEvent) {
        if (!drag) return;

        const moved = Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY);
        const quick = performance.now() - drag.startedAt < 500;
        drag = null;

        if (moved < 6 && quick) {
            const hit = tileAt(event.clientX, event.clientY);
            if (hit) flyTo(hit.tile);
        }

        if (reducedMotion) view.velocity = 0;
    }

    function onPointerLeave() {
        hovered = null;
        pointer.set(2, 2);
    }

    function onWheel(event: WheelEvent) {
        event.preventDefault();
        flight = null;
        view.fovTarget = MathUtils.clamp(
            view.fovTarget + event.deltaY * (event.ctrlKey ? 0.25 : 0.04),
            FOV.min,
            FOV.max,
        );
        if (reducedMotion) view.fov = view.fovTarget;
    }

    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.style.cursor = 'grab';

    const resizeObserver = new ResizeObserver(() => {
        const { clientWidth, clientHeight } = container;
        renderer.setSize(clientWidth, clientHeight, false);
        camera.aspect = clientWidth / Math.max(clientHeight, 1);
        camera.updateProjectionMatrix();
    });
    resizeObserver.observe(container);

    renderer.setAnimationLoop(() => {
        const ease = reducedMotion ? 1 : 0.12;

        if (!drag && !flight && Math.abs(view.velocity) > 0.00005) {
            view.yaw += view.velocity;
            view.yawTarget = view.yaw;
            view.velocity *= 0.94;
        } else if (!drag) {
            view.yaw += (view.yawTarget - view.yaw) * ease;
        }

        view.pitch += (view.pitchTarget - view.pitch) * ease;
        view.fov += (view.fovTarget - view.fov) * ease;
        radius += (radiusTarget - radius) * ease;

        wall.rotation.y = view.yaw;
        camera.rotation.x = view.pitch;
        camera.fov = view.fov;
        camera.updateProjectionMatrix();

        for (const tile of tiles.values()) {
            const isHovered = tile === hovered && !drag;
            const loaded = Boolean(tile.mesh.material.map);

            tile.angle += (tile.target.angle - tile.angle) * ease;
            tile.y += (tile.target.y - tile.y) * (reducedMotion ? 1 : 0.09);
            tile.lift += ((isHovered ? 0.35 : 0) - tile.lift) * ease;
            tile.scale += ((isHovered ? 1.05 : 1) - tile.scale) * ease;
            tile.opacity += ((loaded ? 1 : 0.35) - tile.opacity) * (reducedMotion ? 1 : 0.08);

            const distance = radius - tile.lift;
            tile.mesh.position.set(Math.sin(tile.angle) * distance, tile.y, -Math.cos(tile.angle) * distance);
            tile.mesh.lookAt(0, tile.y, 0);

            if (isHovered && !reducedMotion) {
                tile.mesh.rotateY((hoverUv.x - 0.5) * 0.25);
                tile.mesh.rotateX(-(hoverUv.y - 0.5) * 0.2);
            }

            tile.mesh.scale.setScalar(tile.scale);
            tile.mesh.material.opacity = tile.opacity;
            tile.mesh.material.transparent = tile.opacity < 0.995;
        }

        if (hovered && !drag) {
            hovered.mesh.getWorldPosition(glint.position);
            glint.position.multiplyScalar(0.55);
            glint.intensity += (6 - glint.intensity) * 0.15;
        } else {
            glint.intensity *= 0.85;
        }

        if (
            flight &&
            !flight.opened &&
            Math.abs(view.yawTarget - view.yaw) < 0.004 &&
            Math.abs(view.fovTarget - view.fov) < 0.3
        ) {
            flight.opened = true;
            onOpen(flight.tile.photo.id);
        }

        renderer.render(scene, camera);
    });

    return {
        setPhotos,
        rotateBy,
        openCentered,
        returnFromPhoto,
        dispose() {
            renderer.setAnimationLoop(null);
            resizeObserver.disconnect();
            canvas.removeEventListener('pointerdown', onPointerDown);
            canvas.removeEventListener('pointermove', onPointerMove);
            canvas.removeEventListener('pointerup', onPointerUp);
            canvas.removeEventListener('pointercancel', onPointerUp);
            canvas.removeEventListener('pointerleave', onPointerLeave);
            canvas.removeEventListener('wheel', onWheel);

            for (const tile of tiles.values()) removeTile(tile);

            renderer.dispose();
            renderer.forceContextLoss();
            canvas.remove();
        },
    };
}

function angleDelta(from: number, to: number): number {
    return MathUtils.euclideanModulo(to - from + Math.PI, Math.PI * 2) - Math.PI;
}
