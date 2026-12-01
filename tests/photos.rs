use app::jobs::GeneratePhotoThumbnail;
use app::models::{Gallery, Photo, User};
use laravel::http::client::Attachment;
use laravel::model::{create, update};
use laravel::testing::prelude::*;
use laravel::{queue, storage};

#[laravel::test]
async fn owners_can_upload_a_photo(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("local")?;
    let queue = queue::fake();
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;

    app.post(format!("/galleries/{}/photos", gallery.id))
        .acting_as(&user)
        .attach("photo", Attachment::fake_image("sunset.png", 640, 480))
        .await
        .assert_redirect();

    let photo = Photo::first_where(Photo::gallery_id.eq(gallery.id))
        .await?
        .expect("the photo was saved");
    assert_eq!(photo.original_name, "sunset.png");
    assert!(photo.path.starts_with(&gallery.directory()));
    disk.assert_exists(&photo.path).await;
    queue.assert_pushed_where::<GeneratePhotoThumbnail>(|job| job.photo.id == photo.id);

    Ok(())
}

#[laravel::test]
async fn uploaded_photos_get_a_thumbnail(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("local")?;
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;

    app.post(format!("/galleries/{}/photos", gallery.id))
        .acting_as(&user)
        .attach("photo", Attachment::fake_image("wide.png", 1600, 900))
        .await
        .assert_redirect();

    let photo = Photo::first_where(Photo::gallery_id.eq(gallery.id))
        .await?
        .expect("the photo was saved");
    assert_eq!((photo.width, photo.height), (Some(1600), Some(900)));
    disk.assert_exists(&photo.thumbnail_destination()).await;

    Ok(())
}

#[laravel::test]
async fn only_images_may_be_uploaded(app: Application) -> laravel::Result<()> {
    let _disk = storage::fake("local")?;
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;

    app.post(format!("/galleries/{}/photos", gallery.id))
        .acting_as(&user)
        .attach("photo", Attachment::from_data("not an image", "notes.png"))
        .await
        .assert_invalid(&["photo"]);

    app.assert_database_count("photos", 0).await;

    Ok(())
}

#[laravel::test]
async fn nobody_else_can_upload_to_a_gallery(app: Application) -> laravel::Result<()> {
    let _disk = storage::fake("local")?;
    let intruder = User::factory().create().await?;
    let gallery = Gallery::factory().create().await?;
    let url = format!("/galleries/{}/photos", gallery.id);

    app.post(&url)
        .attach("photo", Attachment::fake_image("a.png", 10, 10))
        .await
        .assert_redirect_to("/login");

    app.post(&url)
        .acting_as(&intruder)
        .attach("photo", Attachment::fake_image("a.png", 10, 10))
        .await
        .assert_not_found();

    app.assert_database_count("photos", 0).await;

    Ok(())
}

#[laravel::test]
async fn owners_can_caption_a_photo(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;
    let photo = create!(Photo::factory() { gallery: &gallery }).await?;

    app.patch(format!("/galleries/{}/photos/{}", gallery.id, photo.id))
        .acting_as(&user)
        .form([("caption", "Golden hour")])
        .await
        .assert_redirect();

    app.assert_database_has("photos", json!({ "id": photo.id, "caption": "Golden hour" }))
        .await;

    Ok(())
}

#[laravel::test]
async fn other_users_cannot_caption_or_delete_a_photo(app: Application) -> laravel::Result<()> {
    let intruder = User::factory().create().await?;
    let photo = Photo::factory().create().await?;
    let url = format!("/galleries/{}/photos/{}", photo.gallery_id, photo.id);

    app.patch(&url)
        .acting_as(&intruder)
        .form([("caption", "Mine now")])
        .await
        .assert_not_found();
    app.delete(&url).acting_as(&intruder).await.assert_not_found();

    app.assert_model_exists(&photo).await;

    Ok(())
}

#[laravel::test]
async fn a_photo_is_only_found_through_its_own_gallery(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let own_gallery = create!(Gallery::factory() { user: &user }).await?;
    let someone_elses = Photo::factory().create().await?;
    let base = format!("/galleries/{}/photos/{}", own_gallery.id, someone_elses.id);

    app.get(format!("{base}/file"))
        .acting_as(&user)
        .await
        .assert_not_found();
    app.get(format!("{base}/thumbnail"))
        .acting_as(&user)
        .await
        .assert_not_found();
    app.patch(&base)
        .acting_as(&user)
        .form([("caption", "Mine now")])
        .await
        .assert_not_found();
    app.delete(&base).acting_as(&user).await.assert_not_found();

    app.assert_model_exists(&someone_elses).await;

    Ok(())
}

#[laravel::test]
async fn deleting_a_photo_removes_its_files(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("local")?;
    let user = User::factory().create().await?;
    let mut gallery = create!(Gallery::factory() { user: &user }).await?;
    let photo = create!(Photo::factory() {
        gallery: &gallery,
        path: "galleries/original.jpg",
        thumbnail_path: "galleries/thumbnail.jpg",
    })
    .await?;
    update!(gallery {
        cover_photo_id: photo.id
    })
    .await?;
    storage::put("galleries/original.jpg", "original").await?;
    storage::put("galleries/thumbnail.jpg", "thumbnail").await?;

    app.delete(format!("/galleries/{}/photos/{}", gallery.id, photo.id))
        .acting_as(&user)
        .await
        .assert_redirect();

    app.assert_model_missing(&photo).await;
    disk.assert_missing("galleries/original.jpg").await;
    disk.assert_missing("galleries/thumbnail.jpg").await;

    let gallery = Gallery::find_or_fail(gallery.id).await?;
    assert_eq!(gallery.cover_photo_id, None);

    Ok(())
}

#[laravel::test]
async fn owners_can_view_a_photo_and_its_thumbnail(app: Application) -> laravel::Result<()> {
    let _disk = storage::fake("local")?;
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;
    let photo = create!(Photo::factory() {
        gallery: &gallery,
        path: "galleries/original.jpg",
        thumbnail_path: "galleries/thumbnail.jpg",
    })
    .await?;
    storage::put("galleries/original.jpg", "original bytes").await?;
    storage::put("galleries/thumbnail.jpg", "thumbnail bytes").await?;
    let base = format!("/galleries/{}/photos/{}", gallery.id, photo.id);

    app.get(format!("{base}/file"))
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_see("original bytes");
    app.get(format!("{base}/thumbnail"))
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_see("thumbnail bytes");

    Ok(())
}

#[laravel::test]
async fn browsers_may_keep_photos_privately(app: Application) -> laravel::Result<()> {
    let _disk = storage::fake("local")?;
    let user = User::factory().create().await?;
    let intruder = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;
    let photo = create!(Photo::factory() { gallery: &gallery, path: "galleries/original.jpg" }).await?;
    storage::put("galleries/original.jpg", "original bytes").await?;
    let base = format!("/galleries/{}/photos/{}", gallery.id, photo.id);

    for url in [format!("{base}/file"), format!("{base}/thumbnail")] {
        app.get(&url)
            .acting_as(&user)
            .await
            .assert_ok()
            .assert_header_contains("cache-control", "private")
            .assert_header_contains("cache-control", "immutable");

        app.get(&url)
            .acting_as(&intruder)
            .await
            .assert_not_found()
            .assert_header_missing("cache-control");
    }

    Ok(())
}

#[laravel::test]
async fn the_thumbnail_falls_back_to_the_original_until_it_is_ready(app: Application) -> laravel::Result<()> {
    let _disk = storage::fake("local")?;
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;
    let photo = create!(Photo::factory() { gallery: &gallery, path: "galleries/original.jpg" }).await?;
    storage::put("galleries/original.jpg", "original bytes").await?;

    app.get(format!("/galleries/{}/photos/{}/thumbnail", gallery.id, photo.id))
        .acting_as(&user)
        .await
        .assert_ok()
        .assert_see("original bytes");

    Ok(())
}

#[laravel::test]
async fn photo_files_are_private(app: Application) -> laravel::Result<()> {
    let _disk = storage::fake("local")?;
    let intruder = User::factory().create().await?;
    let photo = create!(Photo::factory() { path: "galleries/original.jpg" }).await?;
    storage::put("galleries/original.jpg", "original bytes").await?;
    let base = format!("/galleries/{}/photos/{}", photo.gallery_id, photo.id);

    for url in [format!("{base}/file"), format!("{base}/thumbnail")] {
        app.get(&url).await.assert_redirect_to("/login");
        app.get(&url).acting_as(&intruder).await.assert_not_found();
    }

    Ok(())
}
