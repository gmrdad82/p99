use std::io::{Cursor, Write};
use std::path::{Path, PathBuf};

use sha2::{Digest, Sha256};

use crate::paths::{Kind, base, write_private};

const MOST_PIXELS: u64 = 50_000_000;

pub fn is_webp(bytes: &[u8]) -> bool {
    bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP"
}

pub fn shown(bytes: Vec<u8>) -> Result<Vec<u8>, String> {
    if is_webp(&bytes) {
        webp_to_png(&bytes)
    } else {
        Ok(bytes)
    }
}

pub fn webp_to_png(bytes: &[u8]) -> Result<Vec<u8>, String> {
    let mut decoder = image_webp::WebPDecoder::new(Cursor::new(bytes))
        .map_err(|e| format!("the WebP picture can't be read: {e}"))?;
    let (width, height) = decoder.dimensions();
    if u64::from(width) * u64::from(height) > MOST_PIXELS {
        return Err(format!(
            "the WebP picture is too large to show ({width}x{height})"
        ));
    }
    let alpha = decoder.has_alpha();
    let size = decoder
        .output_buffer_size()
        .ok_or("the WebP picture is too large to show")?;
    let mut pixels = vec![0; size];
    decoder
        .read_image(&mut pixels)
        .map_err(|e| format!("the WebP picture can't be read: {e}"))?;
    png(width, height, alpha, &pixels)
}

pub fn png(width: u32, height: u32, alpha: bool, pixels: &[u8]) -> Result<Vec<u8>, String> {
    let channels = if alpha { 4 } else { 3 };
    let row = width as usize * channels;
    if pixels.len() != row * height as usize {
        return Err("the picture's pixels don't match its size".into());
    }
    let mut raw = Vec::with_capacity((row + 1) * height as usize);
    for line in pixels.chunks_exact(row.max(1)).take(height as usize) {
        raw.push(0);
        raw.extend_from_slice(line);
    }
    let mut zlib = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
    zlib.write_all(&raw).map_err(|e| e.to_string())?;
    let data = zlib.finish().map_err(|e| e.to_string())?;
    let mut header = Vec::with_capacity(13);
    header.extend_from_slice(&width.to_be_bytes());
    header.extend_from_slice(&height.to_be_bytes());
    header.extend_from_slice(&[8, if alpha { 6 } else { 2 }, 0, 0, 0]);
    let mut out = b"\x89PNG\r\n\x1a\n".to_vec();
    chunk(&mut out, b"IHDR", &header);
    chunk(&mut out, b"IDAT", &data);
    chunk(&mut out, b"IEND", &[]);
    Ok(out)
}

fn chunk(out: &mut Vec<u8>, kind: &[u8; 4], data: &[u8]) {
    out.extend_from_slice(&(data.len() as u32).to_be_bytes());
    let mut crc = flate2::Crc::new();
    crc.update(kind);
    crc.update(data);
    out.extend_from_slice(kind);
    out.extend_from_slice(data);
    out.extend_from_slice(&crc.sum().to_be_bytes());
}

pub fn viewable(path: &Path) -> PathBuf {
    viewable_in(&base(Kind::Cache).join("p99").join("shown"), path)
}

pub fn viewable_in(root: &Path, path: &Path) -> PathBuf {
    let mut head = [0u8; 12];
    let read = std::fs::File::open(path).and_then(|mut file| {
        use std::io::Read;
        file.read(&mut head)
    });
    if !matches!(read, Ok(12)) || !is_webp(&head) {
        return path.to_path_buf();
    }
    let stamp = std::fs::metadata(path)
        .map(|m| format!("{}:{:?}", m.len(), m.modified().ok()))
        .unwrap_or_default();
    let name =
        crate::sign::hex(&Sha256::digest(format!("{}|{stamp}", path.display()).as_bytes())[..16]);
    let shown = root.join(format!("{name}.png"));
    if shown.exists() {
        return shown;
    }
    let made = std::fs::read(path)
        .map_err(|e| e.to_string())
        .and_then(|bytes| webp_to_png(&bytes))
        .and_then(|png| {
            crate::local::private_dir(root)?;
            write_private(&shown, &png)
        });
    match made {
        Ok(()) => shown,
        Err(_) => path.to_path_buf(),
    }
}

#[cfg(test)]
pub(crate) fn tiny_webp(width: u32, height: u32) -> Vec<u8> {
    let mut pixels = Vec::new();
    for y in 0..height {
        for x in 0..width {
            pixels.extend_from_slice(&[(x * 40) as u8, (y * 40) as u8, 200, 255]);
        }
    }
    let mut out = Vec::new();
    image_webp::WebPEncoder::new(&mut out)
        .encode(&pixels, width, height, image_webp::ColorType::Rgba8)
        .unwrap();
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn decoded(png: &[u8]) -> (u32, u32, u8) {
        assert_eq!(&png[..8], b"\x89PNG\r\n\x1a\n");
        assert_eq!(&png[12..16], b"IHDR");
        let width = u32::from_be_bytes(png[16..20].try_into().unwrap());
        let height = u32::from_be_bytes(png[20..24].try_into().unwrap());
        (width, height, png[25])
    }

    #[test]
    fn a_webp_becomes_a_png_of_its_size_and_other_pictures_pass_untouched() {
        let webp = tiny_webp(5, 3);
        assert!(is_webp(&webp));
        let png = shown(webp).unwrap();
        assert_eq!(decoded(&png), (5, 3, 6));
        let jpeg = vec![0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];
        assert_eq!(shown(jpeg.clone()).unwrap(), jpeg);
        assert_eq!(shown(png.clone()).unwrap(), png);
        assert!(webp_to_png(b"RIFF\0\0\0\0WEBPVP8 broken").is_err());
    }

    #[test]
    fn a_lossy_webp_with_an_icc_profile_becomes_the_png_the_app_tests_load() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"));
        let webp = std::fs::read(root.join("tests/fixtures/face.webp")).unwrap();
        assert!(is_webp(&webp));
        assert_eq!(&webp[12..16], b"VP8X");
        let png = webp_to_png(&webp).unwrap();
        assert_eq!(decoded(&png), (16, 16, 2));
        assert_eq!(
            png,
            std::fs::read(root.join("../ui/tests/faces/face.png")).unwrap()
        );
    }

    #[test]
    fn a_kept_webp_file_is_shown_through_a_png_beside_it_and_anything_else_as_it_is() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("shown-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        let webp = root.join("12");
        std::fs::write(&webp, tiny_webp(4, 4)).unwrap();
        let shown = viewable_in(&root.join("shown"), &webp);
        assert_ne!(shown, webp);
        assert_eq!(decoded(&std::fs::read(&shown).unwrap()), (4, 4, 6));
        assert_eq!(viewable_in(&root.join("shown"), &webp), shown);
        let plain = root.join("13");
        std::fs::write(&plain, b"\x89PNG\r\n\x1a\nmade-up").unwrap();
        assert_eq!(viewable_in(&root.join("shown"), &plain), plain);
        let _ = std::fs::remove_dir_all(&root);
    }
}
