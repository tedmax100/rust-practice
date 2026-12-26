//! 把 ES384 拆開來做：SHA-384、P-384 曲線、ECDSA 三步驟。只供學習，不要用在正式環境。

use p384::elliptic_curve::ops::Reduce;
use p384::elliptic_curve::sec1::ToSec1Point;
use p384::{FieldBytes, ProjectivePoint, Scalar};
use sha2::{Digest, Sha384};

/// 第一步：SHA-384 把任意長度的訊息變成 48 bytes 的指紋。
pub fn fingerprint(message: &[u8]) -> [u8; 48] {
    Sha384::digest(message).into()
}

/// 第二步：在 P-384 上把基準點 G 加 `scalar` 次。正著算很快，反推做不到。
pub fn walk_from_generator(scalar: &Scalar) -> ProjectivePoint {
    ProjectivePoint::GENERATOR * scalar
}

/// 第三步：ECDSA 簽章。`k` 必須保密，而且每次都不同。
///
/// 回傳 `None` 表示這個 `k` 剛好不能用，要換一個。
pub fn sign(private_key: &Scalar, k: &Scalar, message: &[u8]) -> Option<(Scalar, Scalar)> {
    let z = to_scalar(&fingerprint(message));
    let r = x_coordinate(&walk_from_generator(k));
    let k_inverse: Scalar = Option::from(k.invert())?;
    let s = k_inverse * (z + r * private_key);
    let usable = !bool::from(r.is_zero() | s.is_zero());
    usable.then_some((r, s))
}

/// 驗證只需要公鑰：兩條路走到同一個點，簽章就成立。
pub fn verify(public_key: &ProjectivePoint, message: &[u8], (r, s): (Scalar, Scalar)) -> bool {
    let z = to_scalar(&fingerprint(message));
    let Some(s_inverse) = Option::<Scalar>::from(s.invert()) else {
        return false;
    };
    let point = walk_from_generator(&(z * s_inverse)) + *public_key * (r * s_inverse);
    !bool::from(r.is_zero()) && x_coordinate(&point) == r
}

/// 同一個 `k` 簽了兩則訊息，任何人都能算出私鑰。
pub fn steal_private_key(
    (first, (r, s1)): (&[u8], (Scalar, Scalar)),
    (second, (_, s2)): (&[u8], (Scalar, Scalar)),
) -> Option<Scalar> {
    let (z1, z2) = (
        to_scalar(&fingerprint(first)),
        to_scalar(&fingerprint(second)),
    );
    let k = (z1 - z2) * Option::<Scalar>::from((s1 - s2).invert())?;
    let r_inverse: Scalar = Option::from(r.invert())?;
    Some((s1 * k - z1) * r_inverse)
}

fn to_scalar(bytes: &[u8; 48]) -> Scalar {
    Scalar::reduce(&FieldBytes::from(*bytes))
}

/// 無窮遠點沒有 x 座標，回傳 0，呼叫端會拒絕。
fn x_coordinate(point: &ProjectivePoint) -> Scalar {
    point
        .to_affine()
        .to_sec1_point(false)
        .x()
        .map_or(Scalar::ZERO, Scalar::reduce)
}

#[cfg(test)]
mod tests {
    use p384::ecdsa::signature::Verifier;
    use p384::ecdsa::{Signature, SigningKey, VerifyingKey};
    use p384::elliptic_curve::Generate;

    use super::*;

    fn scalar(hex: &str) -> Scalar {
        let mut bytes = [0; 48];
        for (index, byte) in bytes.iter_mut().enumerate() {
            *byte = u8::from_str_radix(&hex[index * 2..index * 2 + 2], 16).expect("十六進位");
        }
        to_scalar(&bytes)
    }

    fn random_scalar() -> Scalar {
        *SigningKey::generate().as_nonzero_scalar().as_ref()
    }

    /// RFC 6979 附錄 A.2.6 連 k 都有公布，可以核對每個中間值。
    #[test]
    fn steps_match_rfc_6979() {
        let private_key = scalar(concat!(
            "6b9d3dad2e1b8c1c05b19875b6659f4de23c3b667bf297ba9aa47740787137d8",
            "96d5724e4c70a825f872c9ea60d2edf5",
        ));
        let k = scalar(concat!(
            "94ed910d1a099dad3254e9242ae85abde4ba15168eaf0ca87a555fd56d10fbca",
            "2907e3e83ba95368623b8c4686915cf9",
        ));
        let r = scalar(concat!(
            "94edbb92a5ecb8aad4736e56c691916b3f88140666ce9fa73d64c4ea95ad133c",
            "81a648152e44acf96e36dd1e80fabe46",
        ));
        let s = scalar(concat!(
            "99ef4aeb15f178cea1fe40db2603138f130e740a19624526203b6351d0a3a94f",
            "a329c145786e679e7b82c71a38628ac8",
        ));
        assert_eq!(sign(&private_key, &k, b"sample"), Some((r, s)));
    }

    #[test]
    fn our_signature_passes_the_real_verifier() {
        let (private_key, k) = (random_scalar(), random_scalar());
        let (r, s) = sign(&private_key, &k, b"hello").expect("隨機的 k 幾乎都能用");
        let public_key = walk_from_generator(&private_key);
        assert!(verify(&public_key, b"hello", (r, s)));
        assert!(!verify(&public_key, b"hellO", (r, s)));

        let signature = Signature::from_scalars(r, s).expect("r、s 都在範圍內");
        let key = VerifyingKey::from_affine(public_key.to_affine()).expect("公鑰在曲線上");
        assert!(key.verify(b"hello", &signature).is_ok());
    }

    #[test]
    fn zero_signature_is_rejected() {
        let public_key = walk_from_generator(&random_scalar());
        assert!(!verify(&public_key, b"hello", (Scalar::ZERO, Scalar::ZERO)));
        assert!(!verify(&public_key, b"hello", (Scalar::ZERO, Scalar::ONE)));
    }

    #[test]
    fn reusing_k_reveals_the_private_key() {
        let (private_key, k) = (random_scalar(), random_scalar());
        let first = sign(&private_key, &k, b"pay 10").expect("隨機的 k 幾乎都能用");
        let second = sign(&private_key, &k, b"pay 99").expect("隨機的 k 幾乎都能用");
        assert_eq!(first.0, second.0, "k 相同，r 就相同");
        assert_eq!(
            steal_private_key((b"pay 10", first), (b"pay 99", second)),
            Some(private_key)
        );
    }

    #[test]
    fn one_flipped_bit_changes_about_half_of_the_fingerprint() {
        let (before, after) = (fingerprint(b"hello"), fingerprint(b"hellm"));
        let changed: u32 = before
            .iter()
            .zip(after)
            .map(|(a, b)| (a ^ b).count_ones())
            .sum();
        assert!(
            (150..=234).contains(&changed),
            "384 個位元裡變了 {changed} 個"
        );
    }
}
