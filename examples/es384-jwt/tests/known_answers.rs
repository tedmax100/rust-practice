//! 用公開的標準答案檢查實作，並讓兩份獨立的實作互相驗證。

use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use base64::Engine;
use jsonwebtoken::crypto;
use jsonwebtoken::{Algorithm, DecodingKey, EncodingKey};
use p384::ecdsa::signature::{Signer, Verifier};
use p384::ecdsa::{Signature, SigningKey, VerifyingKey};
use p384::elliptic_curve::Generate;
use p384::pkcs8::EncodePrivateKey;
use serde::Deserialize;

const WYCHEPROOF: &str = include_str!("vectors/ecdsa_secp384r1_sha384_p1363_test.json");

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VectorFile {
    number_of_tests: usize,
    test_groups: Vec<VectorGroup>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct VectorGroup {
    public_key: VectorKey,
    tests: Vec<Vector>,
}

#[derive(Deserialize)]
struct VectorKey {
    uncompressed: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Vector {
    tc_id: u32,
    comment: String,
    msg: String,
    sig: String,
    result: String,
}

fn hex(text: &str) -> Vec<u8> {
    (0..text.len())
        .step_by(2)
        .map(|start| u8::from_str_radix(&text[start..start + 2], 16).expect("向量是十六進位"))
        .collect()
}

fn aws_lc_verifies(public_key: &[u8], message: &[u8], signature: &[u8]) -> bool {
    let signature = URL_SAFE_NO_PAD.encode(signature);
    let key = DecodingKey::from_ec_der(public_key);
    crypto::verify(&signature, message, &key, Algorithm::ES384).expect("ES384 有支援")
}

fn rust_crypto_verifies(public_key: &[u8], message: &[u8], signature: &[u8]) -> bool {
    let key = VerifyingKey::from_sec1_bytes(public_key).expect("向量的公鑰都在曲線上");
    Signature::from_slice(signature).is_ok_and(|signature| key.verify(message, &signature).is_ok())
}

fn public_bytes(key: &SigningKey) -> Vec<u8> {
    key.verifying_key().to_sec1_point(false).as_bytes().to_vec()
}

/// RFC 6979 附錄 A.2.6：P-384、SHA-384、訊息 "sample"。
#[test]
fn rfc_6979_signature_matches() {
    let private_key = hex(concat!(
        "6b9d3dad2e1b8c1c05b19875b6659f4de23c3b667bf297ba9aa47740787137d8",
        "96d5724e4c70a825f872c9ea60d2edf5",
    ));
    let expected = hex(concat!(
        "94edbb92a5ecb8aad4736e56c691916b3f88140666ce9fa73d64c4ea95ad133c",
        "81a648152e44acf96e36dd1e80fabe46",
        "99ef4aeb15f178cea1fe40db2603138f130e740a19624526203b6351d0a3a94f",
        "a329c145786e679e7b82c71a38628ac8",
    ));
    let key = SigningKey::from_slice(&private_key).expect("RFC 的私鑰合法");
    let signature: Signature = key.sign(b"sample");
    assert_eq!(signature.to_vec(), expected);
    assert!(aws_lc_verifies(&public_bytes(&key), b"sample", &expected));
}

/// Wycheproof 專門收集實作容易出錯的輸入：R 或 S 為 0、超出範圍、長度錯誤等。
#[test]
fn wycheproof_vectors_agree() {
    let file: VectorFile = serde_json::from_str(WYCHEPROOF).expect("向量檔是合法的 JSON");
    let mut checked = 0;
    for group in &file.test_groups {
        let public_key = hex(&group.public_key.uncompressed);
        for vector in &group.tests {
            let (message, signature) = (hex(&vector.msg), hex(&vector.sig));
            let expected = vector.result == "valid";
            let label = format!("#{} {}", vector.tc_id, vector.comment);
            assert_eq!(
                aws_lc_verifies(&public_key, &message, &signature),
                expected,
                "{label}"
            );
            assert_eq!(
                rust_crypto_verifies(&public_key, &message, &signature),
                expected,
                "{label}"
            );
            checked += 1;
        }
    }
    assert_eq!(checked, file.number_of_tests);
}

#[test]
fn each_implementation_accepts_the_other() {
    let key = SigningKey::generate();
    let public_key = public_bytes(&key);
    let der = key.to_pkcs8_der().expect("私鑰可以編碼");
    let aws_lc_key = EncodingKey::from_ec_der(der.as_bytes());

    let from_rust_crypto: Signature = key.sign(b"message");
    assert!(aws_lc_verifies(
        &public_key,
        b"message",
        &from_rust_crypto.to_bytes()
    ));

    let from_aws_lc = crypto::sign(b"message", &aws_lc_key, Algorithm::ES384).expect("可以簽");
    let from_aws_lc = URL_SAFE_NO_PAD
        .decode(from_aws_lc)
        .expect("簽章是 base64url");
    assert!(rust_crypto_verifies(&public_key, b"message", &from_aws_lc));
}

/// OpenSSL、KMS 常輸出 DER 格式，直接放進 JWT 會驗證失敗。
#[test]
fn der_signature_is_not_a_jws_signature() {
    let key = SigningKey::generate();
    let signature: Signature = key.sign(b"message");
    let der = signature.to_der();
    assert!(!aws_lc_verifies(
        &public_bytes(&key),
        b"message",
        der.as_bytes()
    ));

    let converted = Signature::from_der(der.as_bytes()).expect("DER 可以轉回 R || S");
    assert!(aws_lc_verifies(
        &public_bytes(&key),
        b"message",
        &converted.to_bytes()
    ));
}

/// (R, S) 合法時，(R, n - S) 也合法。所以不能用 token 字串或簽章當作撤銷名單的鍵。
#[test]
fn signature_is_malleable() {
    let key = SigningKey::generate();
    let original: Signature = key.sign(b"message");
    let (r, s) = original.split_scalars();
    let altered = Signature::from_scalars(r, -s).expect("n - S 仍在合法範圍內");
    assert_ne!(original, altered);
    assert!(aws_lc_verifies(
        &public_bytes(&key),
        b"message",
        &altered.to_bytes()
    ));
    assert!(rust_crypto_verifies(
        &public_bytes(&key),
        b"message",
        &altered.to_bytes()
    ));
}

/// `p384` 依 RFC 6979 推導 nonce，結果固定；AWS-LC 使用隨機 nonce，每次不同。
#[test]
fn nonce_strategies_differ() {
    let key = SigningKey::generate();
    let (first, second): (Signature, Signature) = (key.sign(b"message"), key.sign(b"message"));
    assert_eq!(first, second);

    let der = key.to_pkcs8_der().expect("私鑰可以編碼");
    let key = EncodingKey::from_ec_der(der.as_bytes());
    let sign = || crypto::sign(b"message", &key, Algorithm::ES384).expect("可以簽");
    assert_ne!(sign(), sign());
}
