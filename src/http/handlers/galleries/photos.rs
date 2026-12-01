use laravel::http::UploadedFile;
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::storage;

use crate::jobs::GeneratePhotoThumbnail;
use crate::models::{Gallery, GalleryPolicy, Photo, User};

#[laravel::input]
#[validate(authorize(GalleryPolicy::update, route("gallery")))]
pub struct UploadPhoto {
    #[validate(required, image, max_kilobytes(20480))]
    pub photo: UploadedFile,
}

#[laravel::input(fills = Photo)]
#[validate(authorize(GalleryPolicy::update, route("gallery")))]
pub struct EditPhoto {
    #[validate(max_length(500))]
    pub caption: Option<String>,
}

pub async fn store(gallery: Gallery, Valid(input): Valid<UploadPhoto>) -> laravel::Result<Redirect> {
    let path = input.photo.store(gallery.directory()).await?;

    let photo = create!(Photo {
        gallery: &gallery,
        path,
        original_name: original_name(&input.photo),
        size: i64::try_from(input.photo.size()).unwrap_or(i64::MAX),
    })
    .await?;

    GeneratePhotoThumbnail { photo }.dispatch().await?;

    Ok(Redirect::back())
}

pub async fn update(mut photo: Photo, Valid(input): Valid<EditPhoto>) -> laravel::Result<Redirect> {
    update!(photo { ..input }).await?;

    Ok(Redirect::back())
}

pub async fn destroy(user: Authenticated<User>, gallery: Gallery, photo: Photo) -> laravel::Result<Redirect> {
    user.authorize(GalleryPolicy::update, &gallery).await?;

    let files = [Some(photo.path.clone()), photo.thumbnail_path.clone()];
    photo.delete().await?;

    for path in files.into_iter().flatten() {
        storage::delete(&path).await?;
    }

    Ok(Redirect::back())
}

fn original_name(file: &UploadedFile) -> String {
    file.client_name().chars().take(255).collect()
}
