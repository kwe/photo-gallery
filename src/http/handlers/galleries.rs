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

#[laravel::query]
pub struct PhotoUpdates {
    #[default]
    after: i64,
    #[default]
    ids: String,
}

const PHOTOS_PER_PAGE: u64 = 48;
const MAX_PHOTO_UPDATES: usize = 200;

pub async fn show(
    user: Authenticated<User>,
    gallery: Gallery,
    Query(updates): Query<PhotoUpdates>,
) -> laravel::Result<Page> {
    user.authorize(GalleryPolicy::view, &gallery).await?;

    let gallery_id = gallery.id;

    Ok(inertia::render(
        "Galleries/Show",
        props! {
            gallery,
            photo_count => inertia::lazy(async move || {
                Photo::query().filter(Photo::gallery_id.eq(gallery_id)).count().await
            }),
            photos => inertia::scroll_with(async move || {
                Photo::query()
                    .filter(Photo::gallery_id.eq(gallery_id))
                    .order_by(Photo::created_at.desc())
                    .order_by(Photo::id.desc())
                    .cursor_paginate(PHOTOS_PER_PAGE)
                    .await
            }),
            photo_updates => inertia::optional(async move || photo_updates(gallery_id, updates).await),
        },
    ))
}

/// Photos uploaded after the newest one the page has, plus the ones it asks about by ID.
async fn photo_updates(gallery_id: i64, updates: PhotoUpdates) -> laravel::Result<Vec<Photo>> {
    let ids: Vec<i64> = updates
        .ids
        .split(',')
        .filter_map(|id| id.trim().parse().ok())
        .take(MAX_PHOTO_UPDATES)
        .collect();

    Photo::query()
        .filter(Photo::gallery_id.eq(gallery_id) & (Photo::id.gt(updates.after) | Photo::id.is_in(ids)))
        .order_by(Photo::created_at.desc())
        .order_by(Photo::id.desc())
        .limit(MAX_PHOTO_UPDATES as u64)
        .get()
        .await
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
