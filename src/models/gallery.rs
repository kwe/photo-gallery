use laravel::auth::{Access, policy};
use laravel::model::{BelongsTo, Faker, HasMany, IntoCreate, create, factory, model};
use laravel::time::Timestamp;

use crate::models::{Photo, User};

#[model]
pub struct Gallery {
    pub id: i64,
    pub user_id: i64,
    pub name: String,
    pub description: Option<String>,
    pub cover_photo_id: Option<i64>,
    pub created_at: Timestamp,
    pub updated_at: Timestamp,

    #[belongs_to]
    pub user: BelongsTo<User>,
    #[has_many]
    pub photos: HasMany<Photo>,
    #[belongs_to]
    pub cover_photo: BelongsTo<Option<Photo>>,
}

impl Gallery {
    pub fn directory(&self) -> String {
        format!("galleries/{}", self.id)
    }
}

pub struct GalleryPolicy;

#[policy]
impl GalleryPolicy {
    pub fn view(user: &User, gallery: &Gallery) -> Access {
        Self::owner_only(user, gallery)
    }

    pub fn update(user: &User, gallery: &Gallery) -> Access {
        Self::owner_only(user, gallery)
    }

    pub fn delete(user: &User, gallery: &Gallery) -> Access {
        Self::owner_only(user, gallery)
    }
}

impl GalleryPolicy {
    fn owner_only(user: &User, gallery: &Gallery) -> Access {
        if user.id == gallery.user_id {
            Access::allow()
        } else {
            Access::deny_as_not_found()
        }
    }
}

#[factory(Gallery)]
pub struct GalleryFactory;

impl GalleryFactory {
    fn definition(fake: &mut Faker) -> impl IntoCreate<Gallery> {
        create!(Gallery {
            user: User::factory(),
            name: fake.sentence(),
        })
    }
}
