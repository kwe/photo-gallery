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
    })
}
