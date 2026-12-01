use laravel::model::{BelongsTo, Faker, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::Gallery;

#[model]
pub struct Photo {
    pub id: i64,
    pub gallery_id: i64,
    #[serde(skip)]
    pub path: String,
    #[serde(skip)]
    pub thumbnail_path: Option<String>,
    pub original_name: String,
    pub caption: Option<String>,
    pub width: Option<i32>,
    pub height: Option<i32>,
    pub size: i64,
    pub color: Option<String>,
    #[default]
    pub thumbnail_failed: bool,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub gallery: BelongsTo<Gallery>,
}

impl Photo {
    pub fn thumbnail_destination(&self) -> String {
        format!("galleries/{}/thumbnails/{}.jpg", self.gallery_id, self.id)
    }
}

#[factory(Photo)]
pub struct PhotoFactory;

impl PhotoFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Photo> {
        let name = format!("{}.jpg", fake.uuid());

        create!(Photo {
            gallery: Gallery::factory(),
            path: format!("galleries/photos/{name}"),
            original_name: name,
            size: 1024,
        })
    }
}
