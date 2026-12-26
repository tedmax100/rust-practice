//! 手寫的 ES384 JWS，用來看懂格式。正式環境請用 [`crate::verifier`]。

use std::error;
use std::fmt;

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use p384::ecdsa::signature::{Signer, Verifier};
use p384::ecdsa::{Signature, SigningKey, VerifyingKey};

const HEADER: &str = r#"{"alg":"ES384","typ":"JWT"}"#;

/// 驗證失敗。刻意不說明原因，避免洩漏資訊給攻擊者。
#[derive(Debug, PartialEq, Eq)]
pub struct InvalidToken;

impl fmt::Display for InvalidToken {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("token 無效")
    }
}

impl error::Error for InvalidToken {}

/// 產生 `base64url(標頭).base64url(內容).base64url(R || S)`。
pub fn sign(payload: &[u8], key: &SigningKey) -> String {
    let header = URL_SAFE_NO_PAD.encode(HEADER);
    let payload = URL_SAFE_NO_PAD.encode(payload);
    let signing_input = format!("{header}.{payload}");
    // `sign` 內部先算 SHA-384，再做 P-384 ECDSA。
    let signature: Signature = key.sign(signing_input.as_bytes());
    let signature = URL_SAFE_NO_PAD.encode(signature.to_bytes());
    format!("{signing_input}.{signature}")
}

/// 驗證簽章，成功才回傳內容。
///
/// # Errors
///
/// 格式、標頭、簽章任一項不符就回傳 [`InvalidToken`]。
pub fn verify(token: &str, key: &VerifyingKey) -> Result<Vec<u8>, InvalidToken> {
    let (signing_input, signature) = token.rsplit_once('.').ok_or(InvalidToken)?;
    let (header, payload) = signing_input.split_once('.').ok_or(InvalidToken)?;
    // 只接受這一種標頭，所以 token 無法自己選演算法。
    if header != URL_SAFE_NO_PAD.encode(HEADER) {
        return Err(InvalidToken);
    }
    let signature = URL_SAFE_NO_PAD
        .decode(signature)
        .map_err(|_| InvalidToken)?;
    // 必須剛好 96 bytes，而且 R、S 都在合法範圍內。
    let signature = Signature::from_slice(&signature).map_err(|_| InvalidToken)?;
    key.verify(signing_input.as_bytes(), &signature)
        .map_err(|_| InvalidToken)?;
    URL_SAFE_NO_PAD.decode(payload).map_err(|_| InvalidToken)
}

#[cfg(test)]
mod tests {
    use p384::elliptic_curve::Generate;

    use super::*;

    #[test]
    fn round_trip_returns_the_payload() {
        let key = SigningKey::generate();
        let token = sign(br#"{"sub":"alice"}"#, &key);
        assert_eq!(
            verify(&token, key.verifying_key()),
            Ok(br#"{"sub":"alice"}"#.to_vec())
        );
    }

    #[test]
    fn signature_is_96_bytes_or_128_characters() {
        let token = sign(b"{}", &SigningKey::generate());
        let (_, signature) = token.rsplit_once('.').expect("剛簽好的 token 一定有簽章");
        assert_eq!(signature.len(), 128);
        assert_eq!(
            URL_SAFE_NO_PAD.decode(signature).map(|bytes| bytes.len()),
            Ok(96)
        );
    }

    #[test]
    fn changed_payload_is_rejected() {
        let key = SigningKey::generate();
        let token = sign(br#"{"role":"user"}"#, &key);
        let forged = token.replace(
            &URL_SAFE_NO_PAD.encode(br#"{"role":"user"}"#),
            &URL_SAFE_NO_PAD.encode(br#"{"role":"root"}"#),
        );
        assert_ne!(token, forged);
        assert_eq!(verify(&forged, key.verifying_key()), Err(InvalidToken));
    }

    #[test]
    fn another_key_is_rejected() {
        let token = sign(b"{}", &SigningKey::generate());
        let other = SigningKey::generate();
        assert_eq!(verify(&token, other.verifying_key()), Err(InvalidToken));
    }
}
