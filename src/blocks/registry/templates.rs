//! The registry's two HTML pages: the CLI login code, and the answer to an
//! account that may not have one.

use maud::{html, Markup, DOCTYPE};

/// Page skeleton in the site's own stylesheet (`content/theme.css`).
fn layout(title: &str, body: Markup) -> Markup {
    html! {
        (DOCTYPE)
        html lang="en" {
            head {
                meta charset="utf-8";
                meta name="viewport" content="width=device-width, initial-scale=1";
                title { (title) " | wafer.run" }
                link rel="icon" type="image/svg+xml" href="/favicon.svg";
                link rel="stylesheet" href="/css/theme.css";
            }
            body {
                header class="site-header" {
                    a class="wordmark" href="/" { "wafer.run" }
                    a href="/docs" { "Docs" }
                }
                main class="message" { (body) }
            }
        }
    }
}

/// CLI login code display.
///
/// Admin-only: rendered after `require_admin` passes and a fresh code has
/// been issued via `db::issue_cli_code`.
pub fn cli_login_code(code: &str) -> Markup {
    layout(
        "CLI login",
        html! {
            h1 { "CLI login" }
            p { "Paste this code into your terminal. It works once, for 15 minutes." }
            pre { code { (code) } }
        },
    )
}

/// Shown to non-admin users by `auth::require_admin`.
pub fn coming_soon() -> Markup {
    layout(
        "Publishing is closed",
        html! {
            h1 { "Publishing is coming soon" }
            p { "Only administrators can publish packages for now." }
        },
    )
}
