use app::http::handlers::galleries;
use app::models::User;
use laravel::model::create;
use laravel::testing::prelude::*;

#[laravel::test]
async fn guests_can_view_the_register_and_login_pages(app: Application) {
    app.get("/register").await.assert_inertia().component("Auth/Register");
    app.get("/login").await.assert_inertia().component("Auth/Login");
}

#[laravel::test]
async fn people_can_register(app: Application) -> laravel::Result<()> {
    let response = app
        .post("/register")
        .form([
            ("name", "Ada Lovelace"),
            ("email", "Ada@Example.com"),
            ("password", "correct-horse-battery"),
            ("password_confirmation", "correct-horse-battery"),
        ])
        .await;

    response
        .assert_redirect_to(route!(galleries::index)?)
        .assert_authenticated();

    app.assert_database_has("users", json!({ "name": "Ada Lovelace", "email": "ada@example.com" }))
        .await;

    Ok(())
}

#[laravel::test]
async fn registration_requires_a_confirmed_password_and_a_unique_email(app: Application) -> laravel::Result<()> {
    let existing = User::factory().create().await?;

    app.post("/register")
        .form([
            ("name", "Ada Lovelace"),
            ("email", existing.email.as_str()),
            ("password", "correct-horse-battery"),
            ("password_confirmation", "something-else"),
        ])
        .await
        .assert_invalid(&["email", "password"])
        .assert_guest();

    Ok(())
}

#[laravel::test]
async fn users_can_log_in(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { password: "password" }).await?;

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "password")])
        .await
        .assert_redirect_to(route!(galleries::index)?)
        .assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test]
async fn users_cannot_log_in_with_the_wrong_password(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { password: "password" }).await?;

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "not-the-password")])
        .await
        .assert_invalid(&["email"])
        .assert_guest();

    Ok(())
}

#[laravel::test]
async fn repeated_failed_logins_are_throttled(app: Application) -> laravel::Result<()> {
    let user = create!(User::factory() { password: "password" }).await?;

    for _ in 0..5 {
        app.post("/login")
            .form([("email", user.email.as_str()), ("password", "not-the-password")])
            .await
            .assert_invalid_messages(&[("email", "do not match")]);
    }

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "password")])
        .await
        .assert_invalid_messages(&[("email", "Too many login attempts")])
        .assert_guest();

    app.travel(1.minute());

    app.post("/login")
        .form([("email", user.email.as_str()), ("password", "password")])
        .await
        .assert_authenticated_as(&user);

    Ok(())
}

#[laravel::test]
async fn logged_in_users_are_sent_away_from_the_login_page(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.get("/login")
        .acting_as(&user)
        .await
        .assert_redirect_to(route!(galleries::index)?);

    Ok(())
}

#[laravel::test]
async fn users_can_log_out(app: Application) -> laravel::Result<()> {
    let user = User::factory().create().await?;

    app.delete("/logout")
        .acting_as(&user)
        .await
        .assert_redirect_to("/")
        .assert_guest();

    Ok(())
}
