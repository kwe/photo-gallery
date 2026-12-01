pub mod photos;

use laravel::inertia::{self, Page, props};
use laravel::model::{create, update};
use laravel::prelude::*;
use laravel::storage;
use laravel::validation::Sometimes;

use crate::models::{Gallery, GalleryPolicy, Photo, User};

#[laravel::input(fills = Gallery)]
#[validate(authenticated)]
pub struct NewGallery {
    #[validate(required, max_length(255))]
    pub name: String,
    #[validate(max_length(2000))]
    pub description: Option<String>,
}

#[laravel::input(fills = Gallery)]
#[validate(authorize(GalleryPolicy::update, route("gallery")))]
pub struct EditGallery {
    #[validate(required, max_length(255))]
    pub name: Sometimes<String>,
    #[validate(max_length(2000))]
    pub description: Sometimes<Option<String>>,
    #[validate(exists(Photo::id, filter = Photo::gallery_id.eq(route::<Gallery>("gallery"))))]
    pub cover_photo_id: Sometimes<Option<i64>>,
}

#[laravel::auth::page(home)]
pub async fn index(Authenticated(user): Authenticated<User>) -> laravel::Result<Page> {
    let galleries = Gallery::query()
        .filter(Gallery::user_id.eq(user.id))
        .with(Gallery::cover_photo)
        .with(Gallery::photos.query(|photos| {
            photos
                .order_by(Photo::created_at.desc())
                .order_by(Photo::id.desc())
                .limit(1)
        }))
        .with_count(Gallery::photos)
        .order_by(Gallery::created_at.desc())
        .order_by(Gallery::id.desc())
        .get()
        .await?;

    Ok(inertia::render("Galleries/Index", props! { galleries }))
}

pub async fn store(
    Authenticated(user): Authenticated<User>,
    Valid(input): Valid<NewGallery>,
) -> laravel::Result<Redirect> {
    let gallery = create!(Gallery { user: &user, ..input }).await?;

    inertia::flash("toast", "Gallery created.")?;

    Ok(redirect!(show, &gallery))
}

pub async fn show(user: Authenticated<User>, gallery: Gallery) -> laravel::Result<Page> {
    user.authorize(GalleryPolicy::view, &gallery).await?;

    let photos = Photo::query()
        .filter(Photo::gallery_id.eq(gallery.id))
        .order_by(Photo::created_at.desc())
        .order_by(Photo::id.desc())
        .get()
        .await?;

    Ok(inertia::render("Galleries/Show", props! { gallery, photos }))
}

pub async fn update(mut gallery: Gallery, Valid(input): Valid<EditGallery>) -> laravel::Result<Redirect> {
    update!(gallery { ..input }).await?;

    Ok(Redirect::back())
}

pub async fn destroy(user: Authenticated<User>, gallery: Gallery) -> laravel::Result<Redirect> {
    user.authorize(GalleryPolicy::delete, &gallery).await?;

    let directory = gallery.directory();
    gallery.delete().await?;
    storage::delete_directory(&directory).await?;

    inertia::flash("toast", "Gallery deleted.")?;

    Ok(redirect!(index))
}
