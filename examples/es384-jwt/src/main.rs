//! 示範：簽發一個 ES384 access token、驗證，再看竄改後的結果。

use std::error::Error;

use es384_jwt::issuer::Issuer;
use es384_jwt::verifier::{Claims, Policy, TokenVerifier};
use jsonwebtoken::jwk::JwkSet;
use jsonwebtoken::{get_current_timestamp, Algorithm};
use p384::ecdsa::SigningKey;
use p384::elliptic_curve::Generate;
use p384::pkcs8::{EncodePrivateKey, LineEnding};

const ISSUER: &str = "https://auth.example.com";
const AUDIENCE: &str = "orders-api";

fn main() -> Result<(), Box<dyn Error>> {
    // 示範用的臨時金鑰。正式環境的私鑰應該放在 KMS 或 HSM。
    let private_key = SigningKey::generate().to_pkcs8_pem(LineEnding::LF)?;
    let issuer = Issuer::new("2026-12-es384", Algorithm::ES384, &private_key)?;
    let jwks = JwkSet {
        keys: vec![issuer.jwk()?],
    };
    let verifier = TokenVerifier::from_jwks(&jwks, Policy::Es384Only, ISSUER, AUDIENCE)?;

    let token = issuer.issue(&Claims {
        iss: ISSUER.to_owned(),
        sub: "alice".to_owned(),
        aud: AUDIENCE.to_owned(),
        exp: get_current_timestamp() + 300,
        jti: "7f3c".to_owned(),
    })?;
    println!("token（{} 字元）：{token}", token.len());

    let verified = verifier.verify(&token)?;
    println!(
        "通過：{} 使用 {:?}",
        verified.claims.sub, verified.algorithm
    );

    let (signing_input, _) = token.rsplit_once('.').ok_or("token 缺少簽章")?;
    let forged = format!("{signing_input}.{}", "A".repeat(128));
    match verifier.verify(&forged) {
        Ok(_) => println!("不應該通過"),
        Err(reason) => println!("拒絕：{reason}"),
    }
    Ok(())
}
