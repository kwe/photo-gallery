use laravel::db::AnyTransaction;

pub async fn migrate(tx: &mut AnyTransaction<'_>) -> laravel::Result<()> {
    tx.schema()
        .create("galleries", |table| {
            table.id();
            table.foreign_id("user_id").constrained().cascade_on_delete();
            table.string("name");
            table.text("description").nullable();
            table.big_integer("cover_photo_id").nullable();
            table.timestamps();
        })
        .await?;

    tx.schema()
        .create("photos", |table| {
            table.id();
            table.foreign_id("gallery_id").constrained().cascade_on_delete();
            table.string("path");
            table.string("thumbnail_path").nullable();
            table.string("original_name");
            table.string("caption").length(500).nullable();
            table.integer("width").nullable();
            table.integer("height").nullable();
            table.big_integer("size");
            table.boolean("thumbnail_failed").default(false);
            table.timestamps();

            table.index(["gallery_id", "created_at"]);
        })
        .await?;

    tx.schema()
        .alter("galleries", |table| {
            table.foreign(["cover_photo_id"]).references("photos", ["id"]).null_on_delete();
        })
        .await
}
