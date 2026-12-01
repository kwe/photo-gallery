use laravel::prelude::*;
use laravel::storage::{self, FileResponse};

use crate::models::{Gallery, GalleryPolicy, Photo, User};

pub async fn show(user: Authenticated<User>, gallery: Gallery, photo: Photo) -> laravel::Result<FileResponse> {
    user.authorize(GalleryPolicy::view, &gallery).await?;

    storage::response(photo.thumbnail_path.as_deref().unwrap_or(&photo.path))
}
