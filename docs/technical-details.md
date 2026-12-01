# Technical details

How Photo Gallery stores and serves photos, how it makes thumbnails, and how fast it is. The measurements were taken on 2026-12-01 and describe the code as of that date.

## Stack

| Layer | Technology |
| --- | --- |
| Backend | Rust 1.99+, Laravel for Rust 0.1.2 (`laravel-rust`) with the `database-postgres`, `redis` and `sqs` features |
| Database | PostgreSQL (CI runs 18; measured locally on 14) |
| Image processing | `image` 0.25.10 with the JPEG, PNG, GIF, WebP and BMP codecs only |
| Frontend | Inertia 3.8, React 19.3, TypeScript 5.9, Tailwind CSS 4.3, built with Vite Plus |
| Background work | Database-backed queue (`QUEUE_CONNECTION=database`) |
| File storage | The private `local` disk (`storage/app/private`) |

## Data model

- **`users`**: the framework's default user table. Passwords are hashed with bcrypt.
- **`galleries`**: `user_id` (cascade delete), `name`, nullable `description`, and nullable `cover_photo_id`. The cover is a foreign key to `photos` that becomes `NULL` when that photo is deleted.
- **`photos`**: `gallery_id` (cascade delete), `path`, nullable `thumbnail_path`, `original_name`, nullable `caption` (500 characters), nullable `width` and `height`, `size` in bytes, nullable `color` (the main color, as `#rrggbb`), and `thumbnail_failed`. It has an index on `(gallery_id, created_at)`.

`path` and `thumbnail_path` are never sent to the browser. The frontend builds image URLs from the photo and gallery IDs instead.

## Routes

| Method | URI | Handler |
| --- | --- | --- |
| `GET` | `/register`, `/login` | Registration and login pages, for guests only |
| `POST` | `/register`, `/login` | Create an account, log in |
| `DELETE` | `/logout` | Log out |
| `GET` | `/galleries` | Your galleries |
| `POST` | `/galleries` | Create a gallery |
| `GET`, `PATCH`, `DELETE` | `/galleries/{gallery}` | Show, update (name, description, cover), delete |
| `POST` | `/galleries/{gallery}/photos` | Upload one photo |
| `PATCH`, `DELETE` | `/galleries/{gallery}/photos/{photo}` | Update the caption, delete |
| `GET` | `/galleries/{gallery}/photos/{photo}/file` | The original image |
| `GET` | `/galleries/{gallery}/photos/{photo}/thumbnail` | The thumbnail, or the original until the thumbnail exists |

Every route except registration and login requires a logged-in user.

## Privacy and authorization

- **Private galleries:** `GalleryPolicy` allows only the gallery's owner to view, update or delete it. Anyone else gets `404 Not Found` rather than `403 Forbidden`, so other users can't tell whether a gallery exists.
- **Scoped photo routes:** routes with both `{gallery}` and `{photo}` use scoped bindings, so a photo is only found through its own gallery. Putting another gallery's photo ID under your own gallery returns `404`.
- **Private files:** photos live on the private `local` disk. They are served only through the two image routes, which run the same ownership check, never from a public URL.
- **Login throttling:** after 5 failed attempts in a minute for the same email and IP address, further attempts are rejected until the minute is up.

The feature tests cover these rules for every gallery and photo endpoint, as both a guest and another user.

## Uploads

- **One photo per request:** the browser sends each photo in its own request. That gives each file its own progress bar and error message, and keeps each request small.
- **Order:** uploads run one at a time, in the order the photos were added.
- **Accepted files:** JPEG, PNG, GIF, WebP or BMP, up to 20 MB each.
  - The browser checks the type and size first.
  - The server enforces both with the `image` and `max_kilobytes(20480)` rules. The `image` rule checks the file's contents, not its name, so a renamed text file is rejected. SVG is never accepted.
  - The upload route allows request bodies up to 25 MB, above the 20 MB photo limit.
- **Storage layout:**

  ```
  storage/app/private/galleries/{gallery_id}/{random name}.{ext}   originals
  storage/app/private/galleries/{gallery_id}/thumbnails/{photo_id}.jpg
  ```

  The original's file name is random and its extension comes from the file's contents. The name the user gave the file is stored only for display, never used as a path.
- **Deletion:** deleting a photo removes its original and thumbnail. Deleting a gallery removes its whole `galleries/{gallery_id}` directory.

## Thumbnails

Each upload queues a `GeneratePhotoThumbnail` job (`src/jobs/mod.rs`). The job:

1. **Reads the original** from storage, refusing files over 25 MB.
2. **Decodes it** on a blocking thread (`task::spawn_blocking`), so image work never stalls other requests.
3. **Applies the EXIF orientation,** so portrait phone photos come out upright.
4. **Resizes it** to fit within 800 × 800 pixels, keeping the aspect ratio.
5. **Saves a JPEG** at quality 82 to `thumbnails/{photo_id}.jpg`.
6. **Records the oriented original's width and height** on the photo. The grid uses them to reserve space before images load.
7. **Works out the photo's main color** for the [color galaxy](#color-galaxy):
   - The image is shrunk to 64 px and its pixels are counted into 4,096 color buckets (16 levels per channel).
   - Each pixel counts `0.25 + saturation`, so a vivid subject can outweigh a larger grey background. In the tests, a blue subject covering 35% of a grey image comes out blue.
   - The main color is the average of the heaviest bucket.

A job that errors is tried up to 3 times. If every attempt fails, its `failed` hook sets `thumbnail_failed`. The gallery page then shows a "No preview" badge, or a placeholder if the browser can't display the original either.

Until a thumbnail exists, the thumbnail route serves the original, so new photos appear in the grid straight away. While any photo is still processing, the gallery page asks for those photos' latest state every 2 seconds, pausing during uploads (see [Live updates](#live-updates)). It stops once every photo has a thumbnail or has failed.

## Gallery page and infinite scroll

A gallery page loads its photos 48 at a time, newest first, and loads the next 48 as you near the bottom of the page.

- **Server:** `photos` is an Inertia scroll prop (`inertia::scroll_with`) backed by cursor pagination on `created_at` and `id`. Cursor pagination doesn't skip or repeat photos when new ones are uploaded while you scroll. Each page query filters on the last photo's position instead of an `OFFSET`, so deep pages don't scan and discard earlier rows; the `(gallery_id, created_at)` index is there to support that query. `photo_count` is a separate prop, so the header shows the total before every page is loaded.
- **Client:** Inertia's `<InfiniteScroll>` requests only the `photos` prop for each new page, with `preserveUrl` so the cursor never appears in the address bar. The lightbox also fetches the next page when you're 3 photos from the end of what's loaded.
- **Layout:** `PhotoMasonry` places each photo in the shortest column so far, using its stored width and height. Placement depends only on the photos before it, so appending a page never moves photos already on screen. CSS columns, which the grid used before, rebalance the whole list on every append.

### Live updates

Reloading the `photos` prop after an upload or edit would either append page 1 again (duplicates) or, with a reset, drop every page after the first. So the page keeps what infinite scroll has loaded and applies changes in place, using an on-demand `photo_updates` prop (`inertia::optional`), which is never sent unless asked for. Changes are written into the page's own `photos` prop with `router.replace`, so the browser's back button restores them along with the page:

- **Request:** `?after={newest photo id shown}&ids={photos to recheck}`. The response holds photos newer than `after` plus the listed IDs, limited to this gallery and to 200 photos. The page also sends at most 200 IDs.
- **Uploads:** after each upload, the page asks for photos after its newest one, and the new photo appears at the top.
- **Processing and captions:** the page asks again for photos still processing, or for the photo whose caption just changed, and replaces them in place.
- **Deletes:** the photo is removed from the page's `photos` prop, and the request reloads only `gallery` and `photo_count`.

This logic lives in `resources/js/lib/useGalleryPhotos.ts`.

## 3D photo wall

The gallery page has a **Grid / 3D wall** toggle. The choice is remembered in the browser (`localStorage`). The wall is a Three.js scene: `resources/js/wall/scene.ts` holds the scene, and `resources/js/components/PhotoWall.tsx` wraps it for React.

- **Layout:** photos sit on the inside of a cylinder around the camera, in 1, 2 or 3 rows depending on how many there are (up to 8, up to 30, more). Each photo is 1.6 units tall with its stored proportions, and rows are filled shortest first. The cylinder's radius grows so the longest row wraps all the way round, with a minimum of 6 units. The starting zoom depends on the number of rows.
- **Controls:**
  - Drag to turn the wall and tilt the view, with momentum after you let go. Scroll, or pinch on a trackpad, to zoom. While the pointer is over the wall, the scroll wheel zooms instead of scrolling the page.
  - The arrow keys turn the wall, and Enter opens the photo nearest the middle.
  - Clicking a photo turns the camera to it, zooms in, then opens the normal lightbox. Closing the lightbox zooms back out.
  - A full-screen button is included. Opening a photo leaves full screen, because the lightbox is outside the full-screen element.
- **Hover:** the photo under the pointer moves forward, grows 5%, tilts toward the pointer, and catches a soft point light.
- **View only:** captions, covers and deleting stay in the grid. The wall shows the same `photos` prop, so it follows changes:
  - **New uploads:** they drop into place, and the wall turns to face them.
  - **Photos deleted from the grid:** they're gone the next time the wall opens.
  - **Finished thumbnails:** they replace the original.
  - **More photos:** **Load more** requests the next page of the scroll prop, so switching back to the grid continues from the same place.
- **Textures:** each photo's thumbnail is fetched, through the browser cache, and decoded with `createImageBitmap` straight to 512 px on its longest side, so a 3:2 photo's texture takes about 0.7 MB of GPU memory, or about 0.9 MB with mipmaps.
- **Fallbacks:**
  - Without WebGL, the wall shows a message and a button back to the grid.
  - With **Reduce motion** turned on in the operating system, momentum, camera flights and animations are turned off.
- **Loading:** Three.js is a shared chunk that's downloaded when someone first opens either 3D view, with the wall's own code in a small chunk beside it.

## Color galaxy

The third view, **Color galaxy**, places every photo in 3D by its main color (`resources/js/galaxy/scene.ts`, wrapped by `resources/js/components/PhotoGalaxy.tsx`). Both 3D views share `SceneFrame.tsx` (overlays, full screen, Load more, the no-WebGL fallback) and `resources/js/three/photoTexture.ts` (thumbnail textures).

- **Layout:** this is the HSL double cone:
  - **Hue:** around the circle.
  - **Lightness:** up the middle, from black at the bottom to white at the top.
  - **Chroma (colorfulness):** outwards. Most photos' main colors are muted, so the distance from the centre is the square root of chroma, which spreads them out while keeping their order.
  - **Overlap:** each photo gets a small, repeatable offset, so identical colors don't sit exactly on top of each other.
- **Guides:** a rainbow ring under the photos shows which hue is where, a faint line up the middle runs from black to white, and distant dust gives a sense of depth.
- **Controls:** Three.js `OrbitControls`.
  - Drag to orbit, scroll to zoom, and right-drag to pan. The galaxy turns slowly on its own until you touch it, and starts again after 8 seconds.
  - The arrow keys orbit 20°, Enter opens the photo nearest the middle, and Escape clears a color filter.
- **Photos:** each is a sprite that always faces the camera.
  - Hovering grows the photo and shows a card with its caption and color.
  - Clicking flies the camera to it, then opens the lightbox, and closing flies back.
- **Color swatches:** reds, oranges, yellows, greens, teals, blues, purples, pinks, and greys:
  - A color highlights photos within 28° of its hue with chroma above 0.12, dims the rest, and flies the camera outside that part of the wheel.
  - Greys highlight photos with chroma at or below 0.12.
  - Clicking the swatch again returns to the overview.
- **Photos without a color:** they're left out and counted ("still waiting for color analysis"). New uploads join when their thumbnail job finishes, through the same live updates as the grid.
- **Existing photos:** for photos uploaded before colors existed, run `cargo run -- photos:colors`. It queues the thumbnail job for every photo that has no color and hasn't failed, in batches of 200.
- **Fallbacks:** the same as the wall: a message without WebGL, and no automatic turning, momentum or camera flights with **Reduce motion**.

### Image sizes

| Image | Original | Thumbnail |
| --- | --- | --- |
| 12 MP photo, 4032 × 3024 JPEG | 5.9 MB | 56 KB (about 1% of the original) |
| Generated demo images, 1067–1600 px | 47 KB on average | 27 KB on average |

Thumbnails are 800 px on their longest side. That's sharp on high-density screens at the grid's tile widths (about 300 px). The lightbox loads the original.

## HTTP caching

Both image routes send:

```
Cache-Control: private, max-age=31536000, immutable
```

- **Why it's safe to cache for a year:**
  - Thumbnail URLs include the photo's `updated_at` (`?v=...`), so a new or regenerated thumbnail gets a new URL.
  - An original's file never changes.
- **`private`:** keeps photos out of shared caches such as proxies and CDNs.
- **Errors aren't cached:** error responses, including the `404` other users get, carry no caching header.
- **Trade-off:** a browser that has viewed a photo keeps its copy after logging out, until the cache expires or is cleared.

## Performance

### Server

These figures were measured on the release build (`cargo build --release`) on an Apple M4 with 10 cores and a local PostgreSQL 14. The load tool was [`hey`](https://github.com/rakyll/hey) with 20 concurrent clients for 6 seconds, logged in as one user. Every response was `200`. They include no network latency, so treat them as the app's own cost.

| Endpoint | Throughput | p50 | p95 | p99 |
| --- | --- | --- | --- | --- |
| `GET /up` (health check, no session) | ~158,000 req/s | 0.1 ms | 0.2 ms | 0.3 ms |
| `GET /galleries` (4 galleries) | ~4,700 req/s | 4.1 ms | 5.1 ms | 6.3 ms |
| `GET /galleries/{id}` (6 photos) | ~8,500 req/s | 2.2 ms | 3.5 ms | 5.1 ms |
| `GET /galleries/{id}` (1,000 photos, first 48) | ~6,300 req/s | 3.0 ms | 4.0 ms | 6.1 ms |
| Next page of 48, as infinite scroll requests it | ~7,900 req/s | 2.4 ms | 3.3 ms | 4.2 ms |
| `GET .../thumbnail` (28 KB image) | ~7,400 req/s | 2.4 ms | 4.5 ms | 7.5 ms |

A gallery's first load is about 14 KB of HTML however many photos it has, and each further page is about 13 KB of JSON. Before infinite scroll, a 1,000-photo gallery sent all its photos at once: 231 KB of HTML, at ~1,000 req/s with an 18.4 ms median.

### Queries per request

Each logged-in request runs 3 statements of session and login bookkeeping: read the session, load the user, and write the session back. Image requests run them too. The session write is the slowest of the three. That's how the framework's database sessions work, not something the app adds. Beyond that:

| Page | Queries |
| --- | --- |
| Your galleries | 4, however many galleries there are: galleries, cover photos, latest photo per gallery, photo counts |
| A gallery, first load | 3: the gallery, its photo count, and the first 48 photos |
| A gallery, next page | 2: the gallery and the next 48 photos |
| An image | 2: the gallery and the photo |

No page runs a query per row (no N+1 queries).

### Upload and thumbnail time

For a 5.9 MB, 12 MP JPEG:

| Build | How it was measured | Upload until thumbnail is ready |
| --- | --- | --- |
| Release | Thumbnail made during the upload request | 0.10–0.13 s |
| Debug, image codecs optimized (current) | Thumbnail made during the upload request | 0.14–0.17 s |
| Debug, image codecs optimized (current) | Through the dev queue worker | 2.3–3.2 s, mostly queue polling |
| Debug, before optimizing the image codecs | Through the dev queue worker | ~4.5 s, including queue polling |

Debug builds compile the `image` crate and its codecs at `opt-level = 3` (see `Cargo.toml`); the rest of the dev build is unchanged. In the test suite, the thumbnail job's tests dropped from 0.43 s to 0.13 s with this change.

With the database queue, a thumbnail appears 2–3 seconds after upload in practice. Most of that is the worker's polling: when the queue is empty, it waits before checking again. Run the worker with a shorter `--sleep`, or use the Redis queue, to shorten it.

### Frontend bundle

Production build (`npm run build`):

| Asset | Size | Gzipped |
| --- | --- | --- |
| `app.js` (React, Inertia, shared code) | 347 KB | 109 KB |
| `app.css` | 30 KB | 6.1 KB |
| Gallery page (`Show`), including infinite scroll, masonry and the view toggle | 18.4 KB | 6.2 KB |
| Three.js, shared by both 3D views | 551 KB | 136 KB, loaded when a 3D view first opens |
| 3D photo wall (`PhotoWall`) | 8.0 KB | 3.5 KB |
| Color galaxy (`PhotoGalaxy`, including `OrbitControls`) | 30 KB | 8.7 KB |
| Galleries page (`Index`) | 3.3 KB | 1.3 KB |
| Login and register pages | 1.3–1.5 KB each | ~0.7 KB each |
| Welcome page WebGPU animation (`terrain`) | 165 KB | 51 KB, loaded only on the welcome page |

Each page loads only its own chunk.

## Known limitations

- **Very long scrolls:** loaded photos stay in the page, so after scrolling through thousands of photos the browser holds thousands of tiles. Thumbnails load lazily, but list virtualization would be needed for galleries far beyond that.
- **3D view memory:** in either 3D view, every loaded photo stays as a texture, about 0.9 MB of GPU memory each. That's around 280 MB for 300 photos, so on low-memory devices, stay in the grid for very large galleries.
- **Main color is one color:** a photo split between two strong colors, such as a blue sky over an orange beach, sits by whichever covers more, not both.
- **3D wall on touch screens:** one-finger drag turns the wall, but there's no two-finger pinch to zoom.
- **Lightbox during uploads:** the lightbox tracks its position in the list, so a new photo arriving at the top while it's open moves it one photo along.
- **Masonry reflow on change:** a new upload, a deleted photo, or a thumbnail that finishes with different proportions can move the photos after it to other columns. Appending pages never does.
- **Session writes:** every request, including each image request, rewrites the session row. Browser caching removes most repeat image requests, but a gallery's first visit still writes once per thumbnail.
- **Single-machine storage:** files are on the local disk. To run more than one server, move to the S3 disk; the code doesn't change, only the disk configuration.
- **Queue polling delay:** see [Upload and thumbnail time](#upload-and-thumbnail-time).
- **Dependabot alerts:** the welcome page's animation library `vgpu` depends on `@modelcontextprotocol/server`, which has open advisories with no patched version. They concern that package's HTTP server code, which this app never runs.

## Reproducing the measurements

1. **Build and start:** build the release binary and start it on a spare port. Setting `QUEUE_CONNECTION=sync` makes thumbnails run during the upload request, so upload timings include them:

   ```sh
   cargo build --release
   QUEUE_CONNECTION=sync LOG_LEVEL=warn APP_DEBUG=false target/release/idea serve --port 8001
   ```

2. **Log in:** log in from the command line. Fetch `/login` to get the `XSRF-TOKEN` cookie, then `POST /login` with that cookie's URL-decoded value in an `X-XSRF-TOKEN` header.
3. **Load-test:** run `hey` with the session cookie:

   ```sh
   hey -z 6s -c 20 -H "Cookie: <session and XSRF cookies>" http://localhost:8001/galleries
   ```

4. **Count queries:** start a server with `LOG_LEVEL=warn,sqlx::query=debug`, which logs every SQL statement with its timing.

The test suite (`cargo test`, 38 tests) covers behavior, not performance.
