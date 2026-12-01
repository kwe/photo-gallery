# Photo Gallery

A private photo gallery built with [Laravel for Rust](https://laravel.com/rust/docs) and an Inertia + React + TypeScript + Tailwind frontend.

![A gallery of photos in a masonry grid, with captions and the cover photo marked](docs/screenshots/gallery.jpg)

## Screenshots

![A curved 3D wall of photos in three rows, viewed from inside](docs/screenshots/wall.jpg)

![Photos floating in 3D above a rainbow ring, grouped by their main color](docs/screenshots/galaxy.jpg)

| Your galleries | Uploading photos |
| --- | --- |
| ![Gallery cards showing each cover photo and photo count](docs/screenshots/galleries.jpg) | ![Three photos uploading, each with its own progress bar](docs/screenshots/uploads.jpg) |
| **Full-screen lightbox** | **Welcome page** |
| ![A photo open in the lightbox with its caption and navigation](docs/screenshots/lightbox.jpg) | ![The welcome page with Get started and Log in buttons](docs/screenshots/welcome.jpg) |

## Features

- Register and log in (login attempts are rate limited).
- Create galleries that only you can see.
- Drag and drop many photos at once, with per-file upload progress.
- Thumbnails are generated in a queued job, with EXIF rotation applied.
- Caption photos, pick a cover photo, and browse in a full-screen lightbox with keyboard navigation.
- Large galleries load 48 photos at a time with infinite scroll, in a masonry grid.
- A 3D photo wall (Three.js): stand inside a curved wall of your photos, drag to look around, scroll to zoom, and click a photo to fly to it.
- A color galaxy: photos float in 3D by their main color (hue around a rainbow ring, brighter higher, more colorful further out). Orbit around it, or pick a color swatch to fly to all your blue photos.
- Deleting a photo or gallery removes its files from storage.

Photos are stored on the private `local` disk and served only through routes that check the gallery belongs to the logged-in user.

For storage layout, thumbnails, caching, benchmarks and image sizes, see [Technical details](docs/technical-details.md).

## Requirements

- Rust (see `rust-version` in `Cargo.toml`)
- Node.js and npm
- PostgreSQL

## Getting started

```sh
cp .env.example .env
cargo run -- key:generate
```

Set `DATABASE_URL` in `.env` to your PostgreSQL server, then:

```sh
npm install
createdb laravel
cargo run -- migrate
cargo run -- db:seed
npm run dev
```

`npm run dev` starts the web server, the queue worker that generates thumbnails, and Vite. Open http://localhost:8000. The seeder creates a `test@example.com` user (see `database/seeders/mod.rs`).

If you already have photos from before the color galaxy was added, run `cargo run -- photos:colors` once to work out their colors.

## Development

```sh
cargo test
cargo clippy --all-targets
cargo fmt
npm run types:check
npm run check
npm run build
```

## License

MIT. See [LICENSE.md](LICENSE.md).
