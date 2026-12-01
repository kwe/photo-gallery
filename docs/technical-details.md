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
- **`photos`**: `gallery_id` (cascade delete), `path`, nullable `thumbnail_path`, `original_name`, nullable `caption` (500 characters), nullable `width` and `height`, `size` in bytes, and `thumbnail_failed`. It has an index on `(gallery_id, created_at)`.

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

A job that errors is tried up to 3 times. If every attempt fails, its `failed` hook sets `thumbnail_failed`. The gallery page then shows a "No preview" badge, or a placeholder if the browser can't display the original either.

Until a thumbnail exists, the thumbnail route serves the original, so new photos appear in the grid straight away. While any photo is still processing, the gallery page reloads its photo list every 2 seconds, pausing during uploads. It stops once every photo has a thumbnail or has failed.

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
| `GET /galleries/{id}` (1,000 photos) | ~1,000 req/s | 18.4 ms | 29.7 ms | 35.9 ms |
| `GET .../thumbnail` (28 KB image) | ~7,400 req/s | 2.4 ms | 4.5 ms | 7.5 ms |

The 1,000-photo gallery page is 231 KB of HTML, because Inertia includes the page's data in the HTML on first load.

### Queries per request

Each logged-in request runs 3 statements of session and login bookkeeping: read the session, load the user, and write the session back. Image requests run them too. The session write is the slowest of the three. That's how the framework's database sessions work, not something the app adds. Beyond that:

| Page | Queries |
| --- | --- |
| Your galleries | 4, however many galleries there are: galleries, cover photos, latest photo per gallery, photo counts |
| A gallery | 2: the gallery and its photos |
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
| Gallery page (`Show`) | 13.8 KB | 4.7 KB |
| Galleries page (`Index`) | 3.3 KB | 1.3 KB |
| Login and register pages | 1.3–1.5 KB each | ~0.7 KB each |
| Welcome page WebGPU animation (`terrain`) | 165 KB | 51 KB, loaded only on the welcome page |

Each page loads only its own chunk.

## Known limitations

- **Large galleries:** a gallery page loads every photo at once. It works well at hundreds of photos. Past a few thousand, add pagination or infinite scrolling; Inertia's `InfiniteScroll` component fits this.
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

The test suite (`cargo test`, 33 tests) covers behavior, not performance.
