use qrcode::{render::svg, types::QrError};
use serde::{Deserialize, Serialize};
use wafer_sdk::*;

#[derive(Deserialize)]
struct Input {
    url: String,
}

#[derive(Serialize)]
struct Output {
    svg: String,
}

struct QrCode;

#[wafer_block(
    name = "myorg/qr-code",
    version = "0.1.0",
    interface = "handler@v1",
    summary = "Turn a link into a QR code",
    skill(
        description = "Turn a link into a QR code",
        parameters = r#"{
            "type": "object",
            "properties": { "url": { "type": "string" } },
            "required": ["url"]
        }"#
    )
)]
impl QrCode {
    fn handle(_msg: Message, body: Vec<u8>) -> GuestResult {
        let input = match serde_json::from_slice::<Input>(&body) {
            Ok(input) => input,
            Err(e) => return bad_input(e.to_string()),
        };
        match qr_code(&input.url) {
            Ok(svg) => respond(&Output { svg }),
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

fn qr_code(url: &str) -> Result<String, QrError> {
    let code = qrcode::QrCode::new(url)?;
    Ok(code.render::<svg::Color>().quiet_zone(false).build())
}
