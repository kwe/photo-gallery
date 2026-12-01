use laravel::auth::{Authenticate, RedirectIfAuthenticated};
use laravel::http::middleware::{CacheHeaders, LimitUploads};
use laravel::prelude::*;
use laravel::routing::{Action, resource};

use crate::http::handlers::{galleries, photo_files, photo_thumbnails, registrations, sessions, welcome};

pub fn routes(route: &mut Router) {
    route.get("/", welcome::show);

    route.middleware(RedirectIfAuthenticated).group(|route| {
        route.get("/register", registrations::create);
        route.post("/register", registrations::store);
        route.get("/login", sessions::create);
        route.post("/login", sessions::store);
    });

    route.middleware(Authenticate).group(|route| {
        route.delete("/logout", sessions::destroy);

        resource!(galleries).except([Action::Create, Action::Edit]);

        resource!(galleries::photos::{store, update, destroy})
            .scope_bindings()
            .middleware_for([Action::Store], LimitUploads::megabytes(25));

        // Thumbnail URLs carry the photo's updated_at and originals never change, so browsers may keep both...
        let cache_images = CacheHeaders::new().private().max_age(365.days()).immutable();

        route.scope_bindings().middleware(cache_images).group(|route| {
            route.get("/galleries/{gallery}/photos/{photo}/file", photo_files::show);
            route.get("/galleries/{gallery}/photos/{photo}/thumbnail", photo_thumbnails::show);
        });
    });

    route.fallback(async || laravel::abort(404));
}
