//! 量測換演算法的代價：`cargo run --release --example cost`。

use std::error::Error;
use std::hint::black_box;
use std::time::{Duration, Instant};

use aws_lc_rs::signature::{
    KeyPair, PqdsaKeyPair, UnparsedPublicKey, ML_DSA_65, ML_DSA_65_SIGNING,
};
use jsonwebtoken::jwk::Jwk;
use jsonwebtoken::{crypto, Algorithm, DecodingKey, EncodingKey};
use p384::elliptic_curve::Generate;
use p384::pkcs8::EncodePrivateKey;

const MESSAGE: &[u8] = &[b'x'; 200];
const BUDGET: Duration = Duration::from_secs(1);

/// 在固定時間內重複執行，回傳平均微秒數。
fn average_micros(mut operation: impl FnMut()) -> f64 {
    for _ in 0..100 {
        operation();
    }
    let started = Instant::now();
    let mut runs = 0_u32;
    while started.elapsed() < BUDGET {
        operation();
        runs += 1;
    }
    started.elapsed().as_secs_f64() * 1e6 / f64::from(runs)
}

fn report(name: &str, signature_bytes: usize, sign: f64, verify: f64) {
    println!("{name:<10} {signature_bytes:>6} bytes  簽 {sign:>7.1} µs  驗 {verify:>7.1} µs");
}

fn measure_ecdsa(algorithm: Algorithm, pkcs8: &[u8]) -> Result<(), Box<dyn Error>> {
    let private_key = EncodingKey::from_ec_der(pkcs8);
    let public_key = DecodingKey::from_jwk(&Jwk::from_encoding_key(&private_key, algorithm)?)?;
    let signature = crypto::sign(MESSAGE, &private_key, algorithm)?;
    assert!(crypto::verify(&signature, MESSAGE, &public_key, algorithm)?);
    let sign = average_micros(|| {
        black_box(crypto::sign(MESSAGE, &private_key, algorithm).is_ok());
    });
    let verify = average_micros(|| {
        black_box(crypto::verify(&signature, MESSAGE, &public_key, algorithm).is_ok());
    });
    // base64url 每 4 個字元代表 3 bytes。
    report(
        &format!("{algorithm:?}"),
        signature.len() * 3 / 4,
        sign,
        verify,
    );
    Ok(())
}

fn measure_ml_dsa_65() -> Result<(), Box<dyn Error>> {
    let key = PqdsaKeyPair::generate(&ML_DSA_65_SIGNING)?;
    let public_key = UnparsedPublicKey::new(&ML_DSA_65, key.public_key().as_ref());
    let mut signature = vec![0; ML_DSA_65_SIGNING.signature_len()];
    let length = key.sign(MESSAGE, &mut signature)?;
    public_key.verify(MESSAGE, &signature[..length])?;
    let mut buffer = signature.clone();
    let sign = average_micros(|| {
        black_box(key.sign(MESSAGE, &mut buffer).is_ok());
    });
    let verify = average_micros(|| {
        black_box(public_key.verify(MESSAGE, &signature[..length]).is_ok());
    });
    report("ML-DSA-65", length, sign, verify);
    Ok(())
}

fn main() -> Result<(), Box<dyn Error>> {
    let p256 = p256::ecdsa::SigningKey::generate().to_pkcs8_der()?;
    let p384 = p384::ecdsa::SigningKey::generate().to_pkcs8_der()?;
    measure_ecdsa(Algorithm::ES256, p256.as_bytes())?;
    measure_ecdsa(Algorithm::ES384, p384.as_bytes())?;
    measure_ml_dsa_65()
}
