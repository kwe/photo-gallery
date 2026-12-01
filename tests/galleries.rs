use app::models::{Gallery, Photo, User};
use laravel::model::{create, update};
use laravel::storage;
use laravel::testing::prelude::*;

#[laravel::test]
async fn guests_are_sent_to_the_login_page(app: Application) -> laravel::Result<()> {
    let gallery = Gallery::factory().create().await?;

    app.get("/galleries").await.assert_redirect_to("/login");
    app.get(format!("/galleries/{}", gallery.id))
        .await
        .assert_redirect_to("/login");
    app.post("/galleries")
        .form([("name", "Holiday")])
        .await
        .assert_redirect_to("/login");

    app.assert_database_count("galleries", 1).await;

    Ok(())
}

#[laravel::test]
async fn users_only_see_their_own_galleries(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    create!(Gallery::factory() { user: &user, name: "Mine" }).await?;
    create!(Gallery::factory() { name: "Someone else's" }).await?;

    app.get("/galleries")
        .acting_as(&user)
        .await
        .assert_inertia()
        .component("Galleries/Index")
        .has_count("galleries", 1)
        .equals("galleries.0.name", "Mine")
        .equals("galleries.0.photos_count", 0);

    Ok(())
}

#[laravel::test]
async fn users_can_create_a_gallery(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/galleries")
        .acting_as(&user)
        .form([("name", "Lisbon"), ("description", "Tiles and trams.")])
        .await
        .assert_redirect();

    let gallery = Gallery::first_where(Gallery::user_id.eq(user.id))
        .await?
        .expect("the gallery was created");
    assert_eq!(gallery.name, "Lisbon");
    assert_eq!(gallery.description.as_deref(), Some("Tiles and trams."));

    Ok(())
}

#[laravel::test]
async fn a_gallery_needs_a_name(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.post("/galleries")
        .acting_as(&user)
        .form([("name", "")])
        .await
        .assert_invalid(&["name"]);

    app.assert_database_count("galleries", 0).await;

    Ok(())
}

#[laravel::test]
async fn owners_can_view_a_gallery_with_its_photos(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;
    Photo::factory()
        .count(2)
        .for_(Photo::gallery, &gallery)
        .create()
        .await?;

    app.get(format!("/galleries/{}", gallery.id))
        .acting_as(&user)
        .await
        .assert_inertia()
        .component("Galleries/Show")
        .equals("gallery.id", gallery.id)
        .equals("photo_count", 2)
        .has_count("photos.data", 2)
        .missing("photos.data.0.path")
        .missing("photo_updates");

    Ok(())
}

#[laravel::test]
async fn a_gallery_loads_its_photos_a_page_at_a_time(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;
    let photos = Photo::factory()
        .count(50)
        .for_(Photo::gallery, &gallery)
        .create()
        .await?;
    let newest = photos.iter().map(|photo| photo.id).max().expect("photos were created");

    let first = app
        .get(format!("/galleries/{}", gallery.id))
        .acting_as(&user)
        .await
        .assert_inertia();
    first
        .equals("photo_count", 50)
        .has_count("photos.data", 48)
        .equals("photos.data.0.id", newest);

    let cursor = first
        .prop("photos.next_cursor")
        .and_then(|cursor| cursor.as_str())
        .expect("a second page")
        .to_owned();

    app.get(format!("/galleries/{}?cursor={cursor}", gallery.id))
        .acting_as(&user)
        .await
        .assert_inertia()
        .has_count("photos.data", 2)
        .equals("photos.next_cursor", json!(null));

    Ok(())
}

#[laravel::test]
async fn photo_updates_return_new_photos_and_the_ones_asked_about(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;
    let watched = create!(Photo::factory() { gallery: &gallery }).await?;
    let unchanged = create!(Photo::factory() { gallery: &gallery }).await?;
    let uploaded = create!(Photo::factory() { gallery: &gallery }).await?;
    let elsewhere = Photo::factory().create().await?;

    let url = format!(
        "/galleries/{}?after={}&ids={},{}",
        gallery.id, unchanged.id, watched.id, elsewhere.id
    );
    let updates = app
        .get(url)
        .acting_as(&user)
        .await
        .assert_inertia()
        .reload_only(&["photo_updates"])
        .await;

    updates
        .has_count("photo_updates", 2)
        .equals("photo_updates.0.id", uploaded.id)
        .equals("photo_updates.1.id", watched.id)
        .missing("photos");

    Ok(())
}

#[laravel::test]
async fn other_users_cannot_see_or_change_a_gallery(app: Application) -> laravel::Result<()> {
    let intruder = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { name: "Private" }).await?;
    let url = format!("/galleries/{}", gallery.id);

    app.get(&url).acting_as(&intruder).await.assert_not_found();
    app.patch(&url)
        .acting_as(&intruder)
        .form([("name", "Hijacked")])
        .await
        .assert_not_found();
    app.delete(&url).acting_as(&intruder).await.assert_not_found();

    app.assert_database_has("galleries", json!({ "id": gallery.id, "name": "Private" }))
        .await;

    Ok(())
}

#[laravel::test]
async fn owners_can_rename_a_gallery(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user, description: "Keep me" }).await?;

    app.patch(format!("/galleries/{}", gallery.id))
        .acting_as(&user)
        .form([("name", "Renamed")])
        .await
        .assert_redirect();

    app.assert_database_has(
        "galleries",
        json!({ "id": gallery.id, "name": "Renamed", "description": "Keep me" }),
    )
    .await;

    Ok(())
}

#[laravel::test]
async fn owners_can_choose_a_cover_photo_from_the_gallery(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;
    let photo = create!(Photo::factory() { gallery: &gallery }).await?;

    app.patch(format!("/galleries/{}", gallery.id))
        .acting_as(&user)
        .json(json!({ "cover_photo_id": photo.id }))
        .await
        .assert_redirect();

    app.assert_database_has("galleries", json!({ "id": gallery.id, "cover_photo_id": photo.id }))
        .await;

    app.patch(format!("/galleries/{}", gallery.id))
        .acting_as(&user)
        .json(json!({ "cover_photo_id": null }))
        .await
        .assert_redirect();

    let gallery = Gallery::find_or_fail(gallery.id).await?;
    assert_eq!(gallery.cover_photo_id, None);

    Ok(())
}

#[laravel::test]
async fn a_cover_photo_must_belong_to_the_gallery(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;
    let gallery = create!(Gallery::factory() { user: &user }).await?;
    let elsewhere = create!(Gallery::factory() { user: &user }).await?;
    let photo = create!(Photo::factory() { gallery: &elsewhere }).await?;

    app.patch(format!("/galleries/{}", gallery.id))
        .acting_as(&user)
        .json(json!({ "cover_photo_id": photo.id }))
        .await
        .assert_invalid(&["cover_photo_id"]);

    Ok(())
}

#[laravel::test]
async fn deleting_a_gallery_removes_its_photos_and_files(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("local")?;
    let user = User::factory().create().await?;
    let mut gallery = create!(Gallery::factory() { user: &user }).await?;
    let original = format!("{}/beach.jpg", gallery.directory());
    let thumbnail = format!("{}/thumbnails/1.jpg", gallery.directory());
    storage::put(&original, "original").await?;
    storage::put(&thumbnail, "thumbnail").await?;
    let photo = create!(Photo::factory() { gallery: &gallery, path: &original }).await?;
    update!(gallery {
        cover_photo_id: photo.id
    })
    .await?;

    app.delete(format!("/galleries/{}", gallery.id))
        .acting_as(&user)
        .await
        .assert_redirect_to("/galleries");

    app.assert_model_missing(&gallery).await;
    app.assert_model_missing(&photo).await;
    disk.assert_missing(&original).await;
    disk.assert_missing(&thumbnail).await;

    Ok(())
}
