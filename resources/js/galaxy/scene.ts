import {
    AdditiveBlending,
    BufferGeometry,
    Color,
    Float32BufferAttribute,
    Line,
    LineBasicMaterial,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    PerspectiveCamera,
    Points,
    PointsMaterial,
    Raycaster,
    Scene,
    Sprite,
    SpriteMaterial,
    SRGBColorSpace,
    TorusGeometry,
    Vector2,
    Vector3,
    WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { loadPhotoTexture, type PhotoTexture } from '@/three/photoTexture';

export interface GalaxyPhoto {
    id: number;
    url: string;
    width: number | null;
    height: number | null;
    color: string;
}

/** A slice of the colour wheel, in degrees, or `'neutral'` for greys, whites and blacks. */
export type Focus = number | 'neutral' | null;

export interface PhotoGalaxy {
    setPhotos(photos: GalaxyPhoto[]): void;
    focus(focus: Focus): void;
    orbitBy(steps: number): void;
    openCentered(): void;
    returnFromPhoto(): void;
    dispose(): void;
}

interface Options {
    reducedMotion: boolean;
    onOpen: (id: number) => void;
    onHover: (id: number | null) => void;
}

interface Star {
    photo: GalaxyPhoto;
    sprite: Sprite;
    hue: number;
    chroma: number;
    position: Vector3;
    scale: number;
    opacity: number;
    texture?: PhotoTexture;
    disposed: boolean;
}

/** Radius of the most colourful photos, and the height between black and white. */
const RADIUS = 9;
const HEIGHT = 10;
const PHOTO_SIZE = 1.7;
const NEUTRAL_CHROMA = 0.12;
const HUE_WINDOW = 28;
const HOME = { position: new Vector3(0, 4.5, 20), target: new Vector3(0, 0, 0) };
const BACKGROUND = new Color('#070709');

/** Builds the colour galaxy inside `container`. Throws when the browser has no WebGL. */
export function createPhotoGalaxy(container: HTMLElement, { reducedMotion, onOpen, onHover }: Options): PhotoGalaxy {
    const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.domElement.className = 'block size-full touch-none outline-none';
    container.append(renderer.domElement);

    const scene = new Scene();
    scene.background = BACKGROUND;

    const camera = new PerspectiveCamera(50, 1, 0.1, 200);
    camera.position.copy(HOME.position);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(HOME.target);
    controls.enableDamping = !reducedMotion;
    controls.dampingFactor = 0.08;
    controls.autoRotate = !reducedMotion;
    controls.autoRotateSpeed = 0.35;
    controls.minDistance = 3;
    controls.maxDistance = 48;
    controls.update();

    for (const decoration of guides()) scene.add(decoration);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const stars = new Map<number, Star>();

    let hovered: Star | null = null;
    let focused: Focus = null;
    let flight: {
        to: { position: Vector3; target: Vector3 };
        star?: Star;
        opened: boolean;
        back?: { position: Vector3; target: Vector3 };
    } | null = null;
    let resumeTimer: ReturnType<typeof setTimeout> | undefined;
    let press: { x: number; y: number; at: number } | null = null;

    function setPhotos(photos: GalaxyPhoto[]) {
        const ids = new Set(photos.map((photo) => photo.id));

        for (const [id, star] of stars) {
            if (!ids.has(id)) removeStar(star);
        }

        for (const photo of photos) {
            const star = stars.get(photo.id);

            if (!star) {
                stars.set(photo.id, addStar(photo));
            } else if (star.photo.url !== photo.url || star.photo.color !== photo.color) {
                star.photo = photo;
                place(star);
                void loadTexture(star);
            }
        }
    }

    function addStar(photo: GalaxyPhoto): Star {
        const material = new SpriteMaterial({ color: new Color(photo.color), transparent: true, opacity: 0 });
        const sprite = new Sprite(material);
        scene.add(sprite);

        const star: Star = {
            photo,
            sprite,
            hue: 0,
            chroma: 0,
            position: new Vector3(),
            scale: 1,
            opacity: 0,
            disposed: false,
        };
        sprite.userData.star = star;
        place(star);
        sprite.position.copy(star.position);
        void loadTexture(star);

        return star;
    }

    /**
     * Hue goes around the circle, lightness up the middle, and chroma outwards, giving the HSL double cone. Most
     * photos' main colours are muted, so the square root of chroma spreads them out while keeping their order.
     */
    function place(star: Star) {
        const color = new Color(star.photo.color);
        const max = Math.max(color.r, color.g, color.b);
        const min = Math.min(color.r, color.g, color.b);
        const hsl = color.getHSL({ h: 0, s: 0, l: 0 });

        star.hue = hsl.h * 360;
        star.chroma = max - min;

        const angle = hsl.h * Math.PI * 2;
        const jitter = scatter(star.photo.id);
        star.position.set(
            Math.cos(angle) * Math.sqrt(star.chroma) * RADIUS + jitter.x,
            (hsl.l - 0.5) * HEIGHT + jitter.y,
            Math.sin(angle) * Math.sqrt(star.chroma) * RADIUS + jitter.z,
        );

        const { width, height } = star.photo;
        const ratio = width && height ? MathUtils.clamp(width / height, 0.5, 2.5) : 1.5;
        star.sprite.userData.size = new Vector2(PHOTO_SIZE * Math.sqrt(ratio), PHOTO_SIZE / Math.sqrt(ratio));
    }

    async function loadTexture(star: Star) {
        const url = star.photo.url;
        const loaded = await loadPhotoTexture(url, (star.photo.width ?? 1) >= (star.photo.height ?? 1), maxAnisotropy);
        if (!loaded) return;

        if (star.disposed || star.photo.url !== url) {
            loaded.dispose();
            return;
        }

        star.texture?.dispose();
        star.texture = loaded;
        star.sprite.material.map = loaded.texture;
        star.sprite.material.color.set(0xffffff);
        star.sprite.material.needsUpdate = true;
    }

    function removeStar(star: Star) {
        star.disposed = true;
        scene.remove(star.sprite);
        star.sprite.material.dispose();
        star.texture?.dispose();
        stars.delete(star.photo.id);

        if (hovered === star) setHovered(null);
    }

    function matches(star: Star): boolean {
        if (focused === null) return true;
        if (focused === 'neutral') return star.chroma <= NEUTRAL_CHROMA;

        return star.chroma > NEUTRAL_CHROMA && Math.abs(hueDelta(star.hue, focused)) <= HUE_WINDOW;
    }

    function focus(next: Focus) {
        focused = next;
        pauseAutoRotate();

        if (next === null) {
            flyTo(HOME);
        } else if (next === 'neutral') {
            const direction = camera.position.clone().sub(controls.target).setY(0).normalize();
            flyTo({ target: new Vector3(0, 0, 0), position: direction.multiplyScalar(14).setY(2) });
        } else {
            const angle = MathUtils.degToRad(next);
            const outward = new Vector3(Math.cos(angle), 0, Math.sin(angle));
            const target = outward.clone().multiplyScalar(RADIUS * 0.5);
            flyTo({ target, position: target.clone().add(outward.multiplyScalar(12)).setY(3) });
        }
    }

    function flyTo(to: { position: Vector3; target: Vector3 }, star?: Star) {
        flight = {
            to: { position: to.position.clone(), target: to.target.clone() },
            star,
            opened: false,
            back: star ? { position: camera.position.clone(), target: controls.target.clone() } : undefined,
        };
        controls.enabled = false;
        pauseAutoRotate();

        if (reducedMotion) {
            camera.position.copy(flight.to.position);
            controls.target.copy(flight.to.target);
        }
    }

    function flyToStar(star: Star) {
        const direction = camera.position.clone().sub(star.sprite.position).normalize();
        flyTo(
            {
                target: star.sprite.position.clone(),
                position: star.sprite.position.clone().add(direction.multiplyScalar(3.2)),
            },
            star,
        );
    }

    function returnFromPhoto() {
        const back = flight?.back;
        flight = null;
        controls.enabled = true;

        if (back) flyTo(back);
    }

    function orbitBy(steps: number) {
        pauseAutoRotate();
        const offset = camera.position.clone().sub(controls.target);
        offset.applyAxisAngle(new Vector3(0, 1, 0), steps * MathUtils.degToRad(20));
        flyTo({ target: controls.target.clone(), position: controls.target.clone().add(offset) });
    }

    function openCentered() {
        const centre = new Vector2(0, 0);
        let nearest: Star | null = null;
        let nearestDistance = Infinity;

        for (const star of stars.values()) {
            if (!matches(star)) continue;

            const projected = star.sprite.position.clone().project(camera);
            if (projected.z > 1) continue;

            const distance = centre.distanceTo(new Vector2(projected.x, projected.y));
            if (distance < nearestDistance) {
                nearest = star;
                nearestDistance = distance;
            }
        }

        if (nearest) flyToStar(nearest);
    }

    function starAt(clientX: number, clientY: number): Star | null {
        const bounds = renderer.domElement.getBoundingClientRect();
        pointer.set(
            ((clientX - bounds.left) / bounds.width) * 2 - 1,
            -((clientY - bounds.top) / bounds.height) * 2 + 1,
        );
        raycaster.setFromCamera(pointer, camera);

        const hits = raycaster.intersectObjects(
            [...stars.values()].map((star) => star.sprite),
            false,
        );
        const hit = hits.map((intersection) => intersection.object.userData.star as Star).find(matches);

        return hit ?? null;
    }

    function setHovered(star: Star | null) {
        if (star === hovered) return;

        hovered = star;
        renderer.domElement.style.cursor = star ? 'pointer' : 'grab';
        onHover(star?.photo.id ?? null);
    }

    function pauseAutoRotate() {
        controls.autoRotate = false;
        clearTimeout(resumeTimer);

        if (!reducedMotion) {
            resumeTimer = setTimeout(() => {
                if (!flight) controls.autoRotate = true;
            }, 8000);
        }
    }

    function onPointerDown(event: PointerEvent) {
        press = { x: event.clientX, y: event.clientY, at: performance.now() };
        if (flight && !flight.star) {
            flight = null;
            controls.enabled = true;
        }
        pauseAutoRotate();
    }

    function onPointerMove(event: PointerEvent) {
        if (event.buttons) return;
        setHovered(starAt(event.clientX, event.clientY));
    }

    function onPointerUp(event: PointerEvent) {
        if (!press) return;

        const moved = Math.hypot(event.clientX - press.x, event.clientY - press.y);
        const quick = performance.now() - press.at < 500;
        press = null;

        if (moved < 6 && quick) {
            const star = starAt(event.clientX, event.clientY);
            if (star) flyToStar(star);
        }
    }

    function onPointerLeave() {
        setHovered(null);
    }

    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointerleave', onPointerLeave);
    canvas.addEventListener('wheel', pauseAutoRotate, { passive: true });
    canvas.style.cursor = 'grab';

    const resizeObserver = new ResizeObserver(() => {
        const { clientWidth, clientHeight } = container;
        renderer.setSize(clientWidth, clientHeight, false);
        camera.aspect = clientWidth / Math.max(clientHeight, 1);
        camera.updateProjectionMatrix();
    });
    resizeObserver.observe(container);

    renderer.setAnimationLoop(() => {
        if (flight) {
            const ease = reducedMotion ? 1 : 0.08;
            camera.position.lerp(flight.to.position, ease);
            controls.target.lerp(flight.to.target, ease);

            const arrived =
                camera.position.distanceTo(flight.to.position) < 0.05 &&
                controls.target.distanceTo(flight.to.target) < 0.05;

            if (arrived && flight.star && !flight.opened) {
                flight.opened = true;
                onOpen(flight.star.photo.id);
            } else if (arrived && !flight.star) {
                flight = null;
                controls.enabled = true;
            }
        }

        controls.update();

        for (const star of stars.values()) {
            const loaded = Boolean(star.sprite.material.map);
            const visible = matches(star);
            const isHovered = star === hovered;
            const ease = reducedMotion ? 1 : 0.1;

            star.opacity += ((visible ? (loaded ? 1 : 0.6) : 0.08) - star.opacity) * ease;
            star.scale += ((isHovered ? 1.6 : visible && focused !== null ? 1.25 : 1) - star.scale) * ease;
            star.sprite.position.lerp(star.position, reducedMotion ? 1 : 0.06);

            const size = star.sprite.userData.size as Vector2;
            star.sprite.scale.set(size.x * star.scale, size.y * star.scale, 1);
            star.sprite.material.opacity = star.opacity;
            star.sprite.renderOrder = isHovered ? 1 : 0;
        }

        renderer.render(scene, camera);
    });

    return {
        setPhotos,
        focus,
        orbitBy,
        openCentered,
        returnFromPhoto,
        dispose() {
            renderer.setAnimationLoop(null);
            clearTimeout(resumeTimer);
            resizeObserver.disconnect();
            controls.dispose();
            canvas.removeEventListener('pointerdown', onPointerDown);
            canvas.removeEventListener('pointermove', onPointerMove);
            canvas.removeEventListener('pointerup', onPointerUp);
            canvas.removeEventListener('pointerleave', onPointerLeave);
            canvas.removeEventListener('wheel', pauseAutoRotate);

            for (const star of stars.values()) removeStar(star);

            scene.traverse((object) => {
                if (object instanceof Mesh || object instanceof Line || object instanceof Points) {
                    object.geometry.dispose();
                    (object.material as MeshBasicMaterial | LineBasicMaterial | PointsMaterial).dispose();
                }
            });
            renderer.dispose();
            renderer.forceContextLoss();
            canvas.remove();
        },
    };
}

/** A rainbow hue ring under the photos, a black-to-white axis up the middle, and faint dust in the distance. */
function guides(): (Mesh | Line | Points)[] {
    const floor = -HEIGHT / 2 - 0.8;

    const axis = new BufferGeometry();
    axis.setAttribute('position', new Float32BufferAttribute([0, -HEIGHT / 2, 0, 0, HEIGHT / 2, 0], 3));
    axis.setAttribute('color', new Float32BufferAttribute([0.15, 0.15, 0.15, 1, 1, 1], 3));

    const dust = new BufferGeometry();
    const dustPositions: number[] = [];

    for (let i = 0; i < 700; i++) {
        const direction = new Vector3(scatter(i + 1).x, scatter(i + 2).y, scatter(i + 3).z).normalize();
        dustPositions.push(...direction.multiplyScalar(45 + (i % 30)).toArray());
    }

    dust.setAttribute('position', new Float32BufferAttribute(dustPositions, 3));

    return [
        hueRing(RADIUS + 0.8, 0.06, floor, 1),
        hueRing(RADIUS + 0.8, 0.35, floor, 0.12),
        new Line(axis, new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.35 })),
        new Points(
            dust,
            new PointsMaterial({
                color: 0xffffff,
                size: 0.15,
                transparent: true,
                opacity: 0.6,
                blending: AdditiveBlending,
                depthWrite: false,
            }),
        ),
    ];
}

/** A flat torus coloured by angle, matching where each hue's photos sit. */
function hueRing(radius: number, tube: number, y: number, opacity: number): Mesh {
    const geometry = new TorusGeometry(radius, tube, 12, 256);
    const positions = geometry.getAttribute('position');
    const colors: number[] = [];
    const color = new Color();

    for (let i = 0; i < positions.count; i++) {
        const angle = Math.atan2(positions.getY(i), positions.getX(i));
        color.setHSL(MathUtils.euclideanModulo(angle / (Math.PI * 2), 1), 0.9, 0.55);
        colors.push(color.r, color.g, color.b);
    }

    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.rotateX(Math.PI / 2);

    const material = new MeshBasicMaterial({
        vertexColors: true,
        transparent: opacity < 1,
        opacity,
        blending: opacity < 1 ? AdditiveBlending : undefined,
        depthWrite: opacity >= 1,
    });
    const ring = new Mesh(geometry, material);
    ring.position.y = y;

    return ring;
}

/** A small, repeatable offset for each photo, so photos of the same colour don't sit exactly on top of each other. */
function scatter(seed: number): Vector3 {
    const random = (n: number) => {
        const x = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
        return x - Math.floor(x) - 0.5;
    };

    return new Vector3(random(1) * 0.9, random(2) * 0.5, random(3) * 0.9);
}

function hueDelta(from: number, to: number): number {
    return MathUtils.euclideanModulo(to - from + 180, 360) - 180;
}
