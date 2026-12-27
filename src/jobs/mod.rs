use std::io::Cursor;

use image::codecs::jpeg::JpegEncoder;
use image::{DynamicImage, ImageDecoder, ImageReader};
use laravel::model::update;
use laravel::queue::{Queueable, job};
use laravel::{storage, task};

use crate::models::Photo;

const THUMBNAIL_SIZE: u32 = 800;
const MAX_SOURCE_BYTES: u64 = 25 * 1024 * 1024;

#[derive(Queueable)]
pub struct GeneratePhotoThumbnail {
    pub photo: Photo,
}

#[job(tries = 3)]
impl GeneratePhotoThumbnail {
    async fn handle(self) -> laravel::Result<()> {
        let mut photo = self.photo;
        let source = storage::get_with_limit(&photo.path, MAX_SOURCE_BYTES).await?;

        let thumbnail = task::spawn_blocking(move || render_thumbnail(&source)).await??;

        let destination = photo.thumbnail_destination();
        storage::put(&destination, thumbnail.jpeg).await?;

        update!(photo {
            thumbnail_path: destination,
            width: thumbnail.width,
            height: thumbnail.height,
            color: thumbnail.color,
            thumbnail_failed: false,
        })
        .await?;

        Ok(())
    }

    async fn failed(self, _error: &laravel::Error) -> laravel::Result<()> {
        let mut photo = self.photo;

        update!(photo { thumbnail_failed: true }).await?;

        Ok(())
    }
}

struct Thumbnail {
    jpeg: Vec<u8>,
    width: i32,
    height: i32,
    color: String,
}

fn render_thumbnail(source: &[u8]) -> Result<Thumbnail, image::ImageError> {
    let mut decoder = ImageReader::new(Cursor::new(source))
        .with_guessed_format()?
        .into_decoder()?;
    let orientation = decoder.orientation()?;

    let mut original = DynamicImage::from_decoder(decoder)?;
    original.apply_orientation(orientation);

    let mut jpeg = Vec::new();
    let thumbnail = original.thumbnail(THUMBNAIL_SIZE, THUMBNAIL_SIZE).into_rgb8();
    thumbnail.write_with_encoder(JpegEncoder::new_with_quality(&mut jpeg, 82))?;

    Ok(Thumbnail {
        jpeg,
        width: i32::try_from(original.width()).unwrap_or(i32::MAX),
        height: i32::try_from(original.height()).unwrap_or(i32::MAX),
        color: main_color(&original),
    })
}

/// The photo's main color as `#rrggbb`: the average of the most common of 4,096 color buckets, with
/// colorful pixels counted a little more so a vivid subject can outweigh a large grey background.
fn main_color(image: &DynamicImage) -> String {
    let mut weights = vec![0.0_f64; 4096];
    let mut sums = vec![[0.0_f64; 3]; 4096];

    for pixel in image.thumbnail(64, 64).into_rgb8().pixels() {
        let [r, g, b] = pixel.0;
        let bucket = usize::from(r >> 4) << 8 | usize::from(g >> 4) << 4 | usize::from(b >> 4);

        let max = f64::from(r.max(g).max(b));
        let min = f64::from(r.min(g).min(b));
        let saturation = if max == 0.0 { 0.0 } else { (max - min) / max };
        let weight = 0.25 + saturation;

        weights[bucket] += weight;
        for (sum, channel) in sums[bucket].iter_mut().zip([r, g, b]) {
            *sum += f64::from(channel) * weight;
        }
    }

    let (bucket, weight) = weights
        .iter()
        .enumerate()
        .max_by(|a, b| a.1.total_cmp(b.1))
        .map(|(bucket, weight)| (bucket, *weight))
        .unwrap_or((0, 0.0));

    if weight == 0.0 {
        return "#000000".to_owned();
    }

    let [r, g, b] = sums[bucket].map(|sum| (sum / weight).round().clamp(0.0, 255.0) as u8);

    format!("#{r:02x}{g:02x}{b:02x}")
}
