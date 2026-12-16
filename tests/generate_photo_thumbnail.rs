use std::io::Cursor;

use app::jobs::GeneratePhotoThumbnail;
use app::models::Photo;
use image::{ImageFormat, Rgb, RgbImage};
use laravel::model::create;
use laravel::storage;
use laravel::testing::prelude::*;

#[laravel::test]
async fn it_stores_a_small_jpeg_and_records_the_dimensions(app: Application) -> laravel::Result<()> {
    let disk = storage::fake("local")?;
    storage::put("galleries/tall.png", png(1200, 2400)).await?;
    let photo = create!(Photo::factory() { path: "galleries/tall.png" }).await?;

    app.job(GeneratePhotoThumbnail { photo: photo.clone() })
        .await
        .assert_succeeded();

    let photo = Photo::find_or_fail(photo.id).await?;
    let destination = photo.thumbnail_destination();
    assert_eq!(photo.thumbnail_path.as_deref(), Some(destination.as_str()));
    assert_eq!((photo.width, photo.height), (Some(1200), Some(2400)));
    disk.assert_exists(&destination).await;

    let thumbnail = image::load_from_memory_with_format(&storage::get(&destination).await?, ImageFormat::Jpeg)?;
    assert_eq!((thumbnail.width(), thumbnail.height()), (400, 800));

    Ok(())
}

#[laravel::test]
async fn it_records_the_main_color(app: Application) -> laravel::Result<()> {
    let _disk = storage::fake("local")?;
    storage::put(
        "galleries/red.png",
        encode(RgbImage::from_pixel(300, 200, Rgb([255, 0, 0]))),
    )
    .await?;
    let photo = create!(Photo::factory() { path: "galleries/red.png" }).await?;

    app.job(GeneratePhotoThumbnail { photo: photo.clone() })
        .await
        .assert_succeeded();

    assert_eq!(Photo::find_or_fail(photo.id).await?.color.as_deref(), Some("#ff0000"));

    Ok(())
}

#[laravel::test]
async fn a_colorful_subject_outweighs_a_larger_grey_background(app: Application) -> laravel::Result<()> {
    let _disk = storage::fake("local")?;
    let image = RgbImage::from_fn(100, 100, |x, _| {
        if x < 35 {
            Rgb([30, 80, 220])
        } else {
            Rgb([128, 128, 128])
        }
    });
    storage::put("galleries/blue.png", encode(image)).await?;
    let photo = create!(Photo::factory() { path: "galleries/blue.png" }).await?;

    app.job(GeneratePhotoThumbnail { photo: photo.clone() })
        .await
        .assert_succeeded();

    assert_eq!(Photo::find_or_fail(photo.id).await?.color.as_deref(), Some("#1e50dc"));

    Ok(())
}

#[laravel::test]
async fn it_fails_when_the_file_is_not_a_readable_image(app: Application) -> laravel::Result<()> {
    let _disk = storage::fake("local")?;
    storage::put("galleries/broken.png", "definitely not a png").await?;
    let photo = create!(Photo::factory() { path: "galleries/broken.png" }).await?;

    app.job(GeneratePhotoThumbnail { photo: photo.clone() })
        .attempt(3)
        .await
        .assert_failed();

    let photo = Photo::find_or_fail(photo.id).await?;
    assert_eq!(photo.thumbnail_path, None);

    Ok(())
}

fn png(width: u32, height: u32) -> Vec<u8> {
    encode(RgbImage::new(width, height))
}

fn encode(image: RgbImage) -> Vec<u8> {
    let mut bytes = Vec::new();
    image
        .write_to(&mut Cursor::new(&mut bytes), ImageFormat::Png)
        .expect("the test image encodes");
    bytes
}
