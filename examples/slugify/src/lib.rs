use serde::{Deserialize, Serialize};
use wafer_sdk::*;

#[derive(Deserialize)]
struct Input {
    text: String,
}

#[derive(Serialize)]
struct Output {
    slug: String,
}

struct Slugify;

#[wafer_block(
    name = "myorg/slugify",
    version = "0.1.0",
    interface = "handler@v1",
    summary = "Turn a title into a URL slug",
    skill(
        description = "Turn a title into a URL slug",
        parameters = r#"{
            "type": "object",
            "properties": { "text": { "type": "string" } },
            "required": ["text"]
        }"#
    )
)]
impl Slugify {
    fn handle(_msg: Message, body: Vec<u8>) -> GuestResult {
        match serde_json::from_slice::<Input>(&body) {
            Ok(input) => respond(&Output {
                slug: slugify(&input.text),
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

fn slugify(text: &str) -> String {
    text.to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}
