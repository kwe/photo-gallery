use laravel::console::{Console, command};
use laravel::queue;
use laravel::stream::TryStreamExt;

use crate::jobs::GeneratePhotoThumbnail;
use crate::models::Photo;

/// Queue thumbnail jobs for photos that don't have a main color yet, so they appear in the color galaxy.
#[command("photos:colors")]
pub async fn photo_colors(console: &mut Console) -> laravel::Result<()> {
    let mut pages = Photo::query()
        .filter(Photo::color.is_null() & Photo::thumbnail_failed.eq(false))
        .chunk_by_id(200);
    let mut queued = 0;

    while let Some(photos) = pages.try_next().await? {
        queued += photos.len();
        queue::bulk(photos.into_iter().map(|photo| GeneratePhotoThumbnail { photo })).await?;
    }

    console.success(format!("Queued {queued} photos for color analysis."));

    Ok(())
}
