use serde::{Deserialize, Serialize};
use wafer_sdk::*;

#[derive(Deserialize)]
struct Input {
    slug: String,
}

#[derive(Serialize)]
struct Output {
    url: String,
}

struct Link;

#[wafer_block(
    name = "myorg/link",
    version = "0.1.0",
    interface = "handler@v1",
    summary = "Turn a slug into a link",
    skill(
        description = "Turn a slug into a link",
        parameters = r#"{
            "type": "object",
            "properties": { "slug": { "type": "string" } },
            "required": ["slug"]
        }"#
    )
)]
impl Link {
    fn handle(_msg: Message, body: Vec<u8>) -> GuestResult {
        match serde_json::from_slice::<Input>(&body) {
            Ok(input) => respond(&Output {
                url: link(&input.slug),
            }),
            Err(e) => bad_input(e.to_string()),
        }
    }
}

fn respond(output: &Output) -> GuestResult {
    GuestResult::respond(serde_json::to_vec(output).unwrap())
}

fn bad_input(why: String) -> GuestResult {
    GuestResult::error(WaferError::new(ErrorCode::InvalidArgument, why))
}

fn link(slug: &str) -> String {
    format!("https://example.com/{slug}")
}
