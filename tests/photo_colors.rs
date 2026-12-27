use app::jobs::GeneratePhotoThumbnail;
use app::models::Photo;
use laravel::model::create;
use laravel::queue;
use laravel::testing::prelude::*;

#[laravel::test]
async fn it_queues_photos_that_have_no_color_yet(app: Application) -> laravel::Result<()> {
    let queue = queue::fake();
    let missing = Photo::factory().count(2).create().await?;
    let colored = create!(Photo::factory() { color: "#336699" }).await?;
    let failed = create!(Photo::factory() { thumbnail_failed: true }).await?;

    app.command("photos:colors")
        .await
        .assert_successful()
        .assert_error_output_contains("Queued 2 photos");

    queue.assert_pushed_times::<GeneratePhotoThumbnail>(2);
    for photo in &missing {
        queue.assert_pushed_where::<GeneratePhotoThumbnail>(|job| job.photo.id == photo.id);
    }
    queue.assert_not_pushed_where::<GeneratePhotoThumbnail>(|job| {
        job.photo.id == colored.id || job.photo.id == failed.id
    });

    Ok(())
}
