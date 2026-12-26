//! 站在攻擊者的角度測試驗證器，並確認 ES256 遷移的每個階段。

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use es384_jwt::issuer::Issuer;
use es384_jwt::verifier::{
    Claims, KeySetError, Policy, Rejection, TokenVerifier, ACCESS_TOKEN_TYPE,
};
use jsonwebtoken::errors::ErrorKind;
use jsonwebtoken::jwk::{Jwk, JwkSet, KeyAlgorithm};
use jsonwebtoken::{
    get_current_timestamp, Algorithm, DecodingKey, EncodingKey, Header, Validation,
};
use p384::elliptic_curve::Generate;
use p384::pkcs8::{EncodePrivateKey, LineEnding};
use serde_json::json;

const ISSUER: &str = "https://auth.example.com";
const AUDIENCE: &str = "orders-api";
const NEW_KID: &str = "2026-12-es384";
const OLD_KID: &str = "2025-01-es256";

fn p384_pem() -> String {
    let key = p384::ecdsa::SigningKey::generate();
    key.to_pkcs8_pem(LineEnding::LF)
        .expect("P-384 私鑰可以編碼")
        .to_string()
}

fn p256_pem() -> String {
    let key = p256::ecdsa::SigningKey::generate();
    key.to_pkcs8_pem(LineEnding::LF)
        .expect("P-256 私鑰可以編碼")
        .to_string()
}

fn es384_issuer() -> Issuer {
    Issuer::new(NEW_KID, Algorithm::ES384, &p384_pem()).expect("PEM 是 PKCS#8")
}

fn es256_issuer() -> Issuer {
    Issuer::new(OLD_KID, Algorithm::ES256, &p256_pem()).expect("PEM 是 PKCS#8")
}

fn jwks(issuers: &[&Issuer]) -> JwkSet {
    JwkSet {
        keys: issuers
            .iter()
            .map(|issuer| issuer.jwk().expect("演算法相符"))
            .collect(),
    }
}

fn verifier(jwks: &JwkSet, policy: Policy) -> TokenVerifier {
    TokenVerifier::from_jwks(jwks, policy, ISSUER, AUDIENCE).expect("JWKS 內容正確")
}

fn claims() -> Claims {
    Claims {
        iss: ISSUER.to_owned(),
        sub: "alice".to_owned(),
        aud: AUDIENCE.to_owned(),
        exp: get_current_timestamp() + 300,
        jti: "7f3c".to_owned(),
    }
}

/// 攻擊者可以自由決定標頭。
fn forged_header(algorithm: Algorithm) -> Header {
    let mut header = Header::new(algorithm);
    header.typ = Some(ACCESS_TOKEN_TYPE.to_owned());
    header.kid = Some(NEW_KID.to_owned());
    header
}

#[track_caller]
fn assert_invalid(verifier: &TokenVerifier, token: &str, expected: &ErrorKind) {
    match verifier.verify(token) {
        Err(Rejection::Invalid(cause)) => {
            assert_eq!(
                std::mem::discriminant(cause.kind()),
                std::mem::discriminant(expected),
                "實際原因：{cause}"
            );
        }
        other => panic!("預期 {expected:?}，實際是 {other:?}"),
    }
}

#[test]
fn valid_es384_token_is_accepted() {
    let issuer = es384_issuer();
    let verifier = verifier(&jwks(&[&issuer]), Policy::Es384Only);
    let claims = claims();
    let token = issuer.issue(&claims).expect("可以簽發");
    let verified = verifier.verify(&token).expect("合法的 token 要通過");
    assert_eq!(verified.claims, claims);
    assert_eq!(verified.algorithm, Algorithm::ES384);
}

#[test]
fn alg_none_is_rejected() {
    let verifier = verifier(&jwks(&[&es384_issuer()]), Policy::Es384Only);
    let header = json!({"alg": "none", "typ": ACCESS_TOKEN_TYPE, "kid": NEW_KID});
    let token = format!(
        "{}.{}.",
        URL_SAFE_NO_PAD.encode(header.to_string()),
        URL_SAFE_NO_PAD.encode(json!(claims()).to_string()),
    );
    assert!(matches!(
        verifier.verify(&token),
        Err(Rejection::Invalid(_))
    ));
}

/// 演算法混淆：把公開的公鑰當成 HMAC 密鑰來簽。
#[test]
fn public_key_used_as_hmac_secret_is_rejected() {
    let issuer = es384_issuer();
    let jwks = jwks(&[&issuer]);
    let public_key = DecodingKey::from_jwk(&jwks.keys[0]).expect("公鑰可以解碼");
    let public_bytes = public_key.try_get_as_bytes().expect("EC 公鑰是一段 bytes");
    let secret = EncodingKey::from_secret(public_bytes).expect("密鑰不是空的");
    let token = jsonwebtoken::encode(&forged_header(Algorithm::HS256), &claims(), &secret)
        .expect("攻擊者可以簽發");
    let verifier = verifier(&jwks, Policy::Es384Only);
    assert_invalid(&verifier, &token, &ErrorKind::InvalidAlgorithm);
}

/// 降級：遷移期間雖然接受 ES256，但 ES384 金鑰的 `kid` 不能拿來配 ES256。
#[test]
fn downgrade_to_es256_under_the_es384_kid_is_rejected() {
    let (new, old) = (es384_issuer(), es256_issuer());
    let verifier = verifier(&jwks(&[&new, &old]), Policy::MigratingFromEs256);
    let attacker = EncodingKey::from_ec_pem(p256_pem().as_bytes()).expect("PEM 是 PKCS#8");
    let token = jsonwebtoken::encode(&forged_header(Algorithm::ES256), &claims(), &attacker)
        .expect("攻擊者可以簽發");
    assert_invalid(&verifier, &token, &ErrorKind::InvalidAlgorithm);
}

/// 攻擊者用自己的金鑰簽名，再把公鑰放進標頭，希望驗證端直接採用。
#[test]
fn key_embedded_in_the_header_is_ignored() {
    let verifier = verifier(&jwks(&[&es384_issuer()]), Policy::Es384Only);
    let attacker = EncodingKey::from_ec_pem(p384_pem().as_bytes()).expect("PEM 是 PKCS#8");
    let mut header = forged_header(Algorithm::ES384);
    header.jwk = Some(Jwk::from_encoding_key(&attacker, Algorithm::ES384).expect("演算法相符"));
    let token = jsonwebtoken::encode(&header, &claims(), &attacker).expect("攻擊者可以簽發");
    assert_invalid(&verifier, &token, &ErrorKind::InvalidSignature);
}

#[test]
fn unknown_kid_is_rejected() {
    let stranger = Issuer::new("stranger", Algorithm::ES384, &p384_pem()).expect("PEM 是 PKCS#8");
    let verifier = verifier(&jwks(&[&es384_issuer()]), Policy::Es384Only);
    let token = stranger.issue(&claims()).expect("可以簽發");
    assert!(matches!(
        verifier.verify(&token),
        Err(Rejection::UnknownKey)
    ));
}

#[test]
fn id_token_is_not_an_access_token() {
    let pem = p384_pem();
    let issuer = Issuer::new(NEW_KID, Algorithm::ES384, &pem).expect("PEM 是 PKCS#8");
    let key = EncodingKey::from_ec_pem(pem.as_bytes()).expect("PEM 是 PKCS#8");
    let mut header = forged_header(Algorithm::ES384);
    header.typ = Some("JWT".to_owned());
    let token = jsonwebtoken::encode(&header, &claims(), &key).expect("可以簽發");
    let verifier = verifier(&jwks(&[&issuer]), Policy::Es384Only);
    assert!(matches!(verifier.verify(&token), Err(Rejection::WrongType)));
}

#[test]
fn wrong_claims_are_rejected() {
    let issuer = es384_issuer();
    let verifier = verifier(&jwks(&[&issuer]), Policy::Es384Only);
    let check = |claims: Claims, expected: ErrorKind| {
        let token = issuer.issue(&claims).expect("可以簽發");
        assert_invalid(&verifier, &token, &expected);
    };
    check(
        Claims {
            aud: "billing-api".to_owned(),
            ..claims()
        },
        ErrorKind::InvalidAudience,
    );
    check(
        Claims {
            iss: "https://evil.example".to_owned(),
            ..claims()
        },
        ErrorKind::InvalidIssuer,
    );
    check(
        Claims {
            exp: get_current_timestamp() - 31,
            ..claims()
        },
        ErrorKind::ExpiredSignature,
    );
}

/// `set_audience` 只在 token 帶有 `aud` 時才檢查，這是函式庫的預設行為。
#[test]
fn missing_audience_passes_library_defaults_but_not_ours() {
    let pem = p384_pem();
    let issuer = Issuer::new(NEW_KID, Algorithm::ES384, &pem).expect("PEM 是 PKCS#8");
    let key = EncodingKey::from_ec_pem(pem.as_bytes()).expect("PEM 是 PKCS#8");
    let without_audience = json!({
        "iss": ISSUER, "sub": "alice", "exp": get_current_timestamp() + 300, "jti": "7f3c",
    });
    let token = jsonwebtoken::encode(&forged_header(Algorithm::ES384), &without_audience, &key)
        .expect("可以簽發");

    let jwks = jwks(&[&issuer]);
    let public_key = DecodingKey::from_jwk(&jwks.keys[0]).expect("公鑰可以解碼");
    let mut defaults = Validation::new(Algorithm::ES384);
    defaults.set_audience(&[AUDIENCE]);
    assert!(jsonwebtoken::decode::<serde_json::Value>(&token, &public_key, &defaults).is_ok());

    // 我們的 Claims 要求 aud 欄位，strict_validation 也把它列為必填。
    assert!(matches!(
        verifier(&jwks, Policy::Es384Only).verify(&token),
        Err(Rejection::Invalid(_))
    ));
}

#[test]
fn both_algorithms_work_while_migrating() {
    let (new, old) = (es384_issuer(), es256_issuer());
    let verifier = verifier(&jwks(&[&new, &old]), Policy::MigratingFromEs256);
    for (issuer, expected) in [(&new, Algorithm::ES384), (&old, Algorithm::ES256)] {
        let token = issuer.issue(&claims()).expect("可以簽發");
        let verified = verifier.verify(&token).expect("遷移期間兩種都要通過");
        assert_eq!(verified.algorithm, expected);
    }
}

/// 遷移完成後，就算 JWKS 忘了移除舊金鑰，本機政策仍然會擋下。
#[test]
fn es256_is_rejected_after_migration_even_if_the_jwks_still_lists_it() {
    let (new, old) = (es384_issuer(), es256_issuer());
    let verifier = verifier(&jwks(&[&new, &old]), Policy::Es384Only);
    let token = old.issue(&claims()).expect("可以簽發");
    assert!(matches!(
        verifier.verify(&token),
        Err(Rejection::UnknownKey)
    ));
}

#[test]
fn p256_key_labelled_es384_is_rejected_at_startup() {
    let mut mislabelled = es256_issuer().jwk().expect("演算法相符");
    mislabelled.common.key_algorithm = Some(KeyAlgorithm::ES384);
    let jwks = JwkSet {
        keys: vec![mislabelled],
    };
    let result = TokenVerifier::from_jwks(&jwks, Policy::Es384Only, ISSUER, AUDIENCE);
    assert!(matches!(result, Err(KeySetError::CurveMismatch(kid)) if kid == OLD_KID));
}

#[test]
fn duplicate_kid_is_rejected_at_startup() {
    let jwks = jwks(&[&es384_issuer(), &es384_issuer()]);
    let result = TokenVerifier::from_jwks(&jwks, Policy::Es384Only, ISSUER, AUDIENCE);
    assert!(matches!(result, Err(KeySetError::DuplicateKeyId(kid)) if kid == NEW_KID));
}

/// 簽發者日後加上 ML-DSA 金鑰時，還沒升級的驗證端不能因此故障。
#[test]
fn ml_dsa_key_in_the_jwks_is_skipped() {
    let issuer = es384_issuer();
    let jwks = json!({"keys": [
        {"kty": "AKP", "alg": "ML-DSA-65", "kid": "2027-ml-dsa", "pub": "AAAA"},
        issuer.jwk().expect("演算法相符"),
    ]});
    let jwks: JwkSet = serde_json::from_value(jwks).expect("看不懂的金鑰不影響解析");
    let verifier = verifier(&jwks, Policy::Es384Only);
    let token = issuer.issue(&claims()).expect("可以簽發");
    assert!(verifier.verify(&token).is_ok());
}
