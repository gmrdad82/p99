use std::collections::VecDeque;
use std::sync::mpsc::{Receiver, channel};
use std::time::{Duration, Instant};

use pito_codecs::media::{Codec, Frame, Packet, Rgba, TimeBase, length_prefixed_to_annexb};
use pito_codecs::{av1, h264, hevc, jpeg, mkv, mp4, vp9};

pub const MOST_BYTES: usize = 128 << 10;

const LIMIT: Duration = Duration::from_secs(5);
const LOOKING: Duration = Duration::from_secs(4);
const SIDE: u32 = 480;
const AIM: usize = 40 << 10;
const QUALITIES: [u8; 4] = [82, 70, 55, 40];
const SHORT: f64 = 6.0;
const AROUND: [f64; 7] = [5.0, 6.0, 7.0, 8.0, 4.0, 3.0, 2.0];
const PARTS: [f64; 5] = [0.5, 0.65, 0.8, 0.35, 0.2];
const MOST_PIXELS: u64 = 4096 * 2304;
const DARK_TOP: f64 = 40.0;
const DARK_MEAN: f64 = 12.0;
const FLAT: f64 = 6.0;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Still {
    pub jpeg: Vec<u8>,
    pub seconds: Option<u32>,
}

pub struct Making {
    begun: Instant,
    made: Receiver<Option<Still>>,
}

impl Making {
    pub fn wait(self) -> Option<Still> {
        let left = LIMIT.saturating_sub(self.begun.elapsed());
        self.made.recv_timeout(left).ok().flatten()
    }
}

pub fn is_video(content_type: &str) -> bool {
    content_type.starts_with("video/")
}

pub fn begin(content_type: &str, bytes: &[u8]) -> Option<Making> {
    if !is_video(content_type) {
        return None;
    }
    let bytes = bytes.to_vec();
    let (tell, made) = channel();
    std::thread::Builder::new()
        .name("p99-frame".to_owned())
        .spawn(move || {
            let _ = tell.send(still(&bytes, Instant::now() + LOOKING));
        })
        .ok()?;
    Some(Making {
        begun: Instant::now(),
        made,
    })
}

pub fn still(bytes: &[u8], until: Instant) -> Option<Still> {
    let film = Film::open(bytes)?;
    let picture = choose(&film, until)?;
    let jpeg = small_jpeg(&picture)?;
    let whole = film.seconds.round();
    Some(Still {
        jpeg,
        seconds: (whole.is_finite() && film.seconds > 0.0 && whole < 1e6)
            .then(|| (whole as u32).max(1)),
    })
}

pub fn times(seconds: f64) -> Vec<f64> {
    if seconds < SHORT {
        PARTS.iter().map(|part| part * seconds).collect()
    } else {
        AROUND.iter().copied().filter(|t| *t < seconds).collect()
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Judged {
    pub good: bool,
    pub worth: f64,
}

pub fn judge(picture: &Rgba) -> Judged {
    let count = (picture.data.len() / 4).max(1) as f64;
    let mut light = [0u32; 256];
    let mut sum = [0f64; 3];
    let mut square = [0f64; 3];
    let mut total = 0f64;
    for pixel in picture.data.chunks_exact(4) {
        for c in 0..3 {
            let v = f64::from(pixel[c]);
            sum[c] += v;
            square[c] += v * v;
        }
        let y = 0.2126 * f64::from(pixel[0])
            + 0.7152 * f64::from(pixel[1])
            + 0.0722 * f64::from(pixel[2]);
        total += y;
        light[(y.round() as usize).min(255)] += 1;
    }
    let mean = total / count;
    let mut above = 0f64;
    let mut top = 0;
    for (level, n) in light.iter().enumerate().rev() {
        above += f64::from(*n);
        if above >= count * 0.05 {
            top = level;
            break;
        }
    }
    let spread = (0..3)
        .map(|c| {
            (square[c] / count - (sum[c] / count).powi(2))
                .max(0.0)
                .sqrt()
        })
        .fold(0.0, f64::max);
    Judged {
        good: top as f64 >= DARK_TOP && mean >= DARK_MEAN && spread >= FLAT,
        worth: spread + mean.min(64.0) / 4.0,
    }
}

fn choose(film: &Film<'_>, until: Instant) -> Option<Rgba> {
    let mut best: Option<(f64, Rgba)> = None;
    let mut looked: Vec<usize> = Vec::new();
    let mut run: Option<Run<'_, '_>> = None;
    for at in times(film.seconds.min(film.reach + 0.001)) {
        let got = match film.key_near(at) {
            Some(key) if looked.contains(&key) => continue,
            Some(key) => {
                looked.push(key);
                film.key_picture(key)
            }
            None => {
                let key = film.key_before(at);
                let going = run.take().filter(|r| r.key == key && r.at < at);
                run = going.or_else(|| Run::new(film, key));
                run.as_mut().and_then(|run| run.to(at, until))
            }
        };
        if let Some(picture) = got {
            let judged = judge(&picture);
            if judged.good {
                return Some(picture);
            }
            if best.as_ref().is_none_or(|(worth, _)| judged.worth > *worth) {
                best = Some((judged.worth, picture));
            }
        }
        if Instant::now() >= until {
            break;
        }
    }
    best.map(|(_, picture)| picture)
        .or_else(|| film.key_picture(film.keys[0].0))
}

fn small_jpeg(picture: &Rgba) -> Option<Vec<u8>> {
    let mut last = None;
    for quality in QUALITIES {
        let made = jpeg::encode(picture, quality).ok()?;
        let fits = made.len() <= AIM;
        last = Some(made);
        if fits {
            break;
        }
    }
    last.filter(|made| made.len() <= MOST_BYTES)
}

enum Source<'a> {
    Mp4(Box<mp4::Reader<&'a [u8]>>),
    Mkv(Box<mkv::Reader<&'a [u8]>>),
}

struct Film<'a> {
    source: Source<'a>,
    track: usize,
    codec: Codec,
    setup: Vec<u8>,
    base: TimeBase,
    turn: u16,
    colour: Option<(u8, bool)>,
    first: f64,
    seconds: f64,
    reach: f64,
    keys: Vec<(usize, f64)>,
}

impl<'a> Film<'a> {
    fn open(bytes: &'a [u8]) -> Option<Film<'a>> {
        let film = if bytes.starts_with(&[0x1a, 0x45, 0xdf, 0xa3]) {
            Film::matroska(bytes)?
        } else {
            Film::boxed(bytes)?
        };
        film.timed()
    }

    fn boxed(bytes: &'a [u8]) -> Option<Film<'a>> {
        let reader = mp4::Reader::new(bytes).ok()?;
        let track = reader.video()?;
        let t = &reader.tracks[track];
        fits(t.width, t.height)?;
        let colour = match t.config() {
            Some(mp4::CodecConfig::Vp9(c)) => Some((c.matrix_coefficients, c.full_range)),
            _ => None,
        };
        Some(Film {
            track,
            codec: t.codec()?,
            setup: t.extradata().unwrap_or_default(),
            base: TimeBase::new(1, t.timescale.max(1)),
            turn: t.rotation(),
            colour,
            first: 0.0,
            seconds: reader.duration_seconds(),
            reach: 0.0,
            keys: Vec::new(),
            source: Source::Mp4(Box::new(reader)),
        })
    }

    fn matroska(bytes: &'a [u8]) -> Option<Film<'a>> {
        let reader = mkv::Reader::new(bytes).ok()?;
        let track = reader.video()?;
        let t = &reader.tracks[track];
        fits(t.width, t.height)?;
        let colour = t.video.as_ref().and_then(|v| v.colour.as_ref()).map(|c| {
            let matrix = c.matrix.and_then(|m| u8::try_from(m).ok()).unwrap_or(2);
            (matrix, c.full_range())
        });
        Some(Film {
            track,
            codec: t.codec()?,
            setup: t.extradata().unwrap_or_default(),
            base: t.time_base,
            turn: t.rotation(),
            colour,
            first: 0.0,
            seconds: reader.duration_seconds(),
            reach: 0.0,
            keys: Vec::new(),
            source: Source::Mkv(Box::new(reader)),
        })
    }

    fn timed(mut self) -> Option<Film<'a>> {
        let stamps: Vec<f64> = (0..self.count())
            .filter_map(|n| self.stamp(n))
            .map(|ticks| self.base.seconds(ticks))
            .collect();
        self.first = stamps
            .iter()
            .copied()
            .fold(f64::INFINITY, f64::min)
            .max(0.0);
        let last = stamps.iter().copied().fold(0.0, f64::max);
        if !self.first.is_finite() {
            return None;
        }
        self.reach = last - self.first;
        if self.seconds <= 0.0 || !self.seconds.is_finite() {
            self.seconds = self.reach;
        }
        let keys: &[u32] = match &self.source {
            Source::Mp4(r) => r.tracks[self.track].keyframes(),
            Source::Mkv(r) => r.tracks[self.track].keyframes(),
        };
        self.keys = keys
            .iter()
            .filter_map(|k| Some((*k as usize, *stamps.get(*k as usize)? - self.first)))
            .collect();
        if self.keys.is_empty() {
            self.keys.push((0, 0.0));
        }
        Some(self)
    }

    fn count(&self) -> usize {
        match &self.source {
            Source::Mp4(r) => r.tracks[self.track].samples.len(),
            Source::Mkv(r) => r.tracks[self.track].samples.len(),
        }
    }

    fn stamp(&self, n: usize) -> Option<i64> {
        match &self.source {
            Source::Mp4(r) => r.tracks[self.track].presentation(n),
            Source::Mkv(r) => r.tracks[self.track].samples.get(n).map(|s| s.pts),
        }
    }

    fn packet(&self, n: usize) -> Option<Packet> {
        match &self.source {
            Source::Mp4(r) => r.packet(self.track, n).ok(),
            Source::Mkv(r) => r.packet(self.track, n).ok(),
        }
    }

    fn time_of(&self, ticks: i64) -> f64 {
        self.base.seconds(ticks) - self.first
    }

    fn key_near(&self, at: f64) -> Option<usize> {
        let near = (self.seconds / 8.0).min(1.0);
        self.keys
            .iter()
            .map(|(key, time)| (*key, (time - at).abs()))
            .filter(|(_, away)| *away <= near)
            .min_by(|a, b| a.1.total_cmp(&b.1))
            .map(|(key, _)| key)
    }

    fn key_before(&self, at: f64) -> usize {
        self.keys
            .iter()
            .filter(|(_, time)| *time <= at)
            .max_by(|a, b| a.1.total_cmp(&b.1))
            .unwrap_or(&self.keys[0])
            .0
    }

    fn key_picture(&self, key: usize) -> Option<Rgba> {
        let mut decoder = Decoder::new(self)?;
        let mut frames = decoder.decode(&self.packet(key)?).unwrap_or_default();
        frames.extend(decoder.flush().unwrap_or_default());
        frames.first().map(|frame| self.small(frame, &decoder))
    }

    fn small(&self, frame: &Frame, decoder: &Decoder) -> Rgba {
        let colour = decoder.colour().or(self.colour).unwrap_or((2, false));
        turned(&shrunk(frame, colour), self.turn)
    }
}

fn fits(width: u32, height: u32) -> Option<()> {
    (u64::from(width) * u64::from(height) <= MOST_PIXELS).then_some(())
}

struct Run<'f, 'a> {
    film: &'f Film<'a>,
    decoder: Decoder,
    key: usize,
    next: usize,
    at: f64,
    held: Option<Frame>,
    ready: VecDeque<Frame>,
    ended: bool,
}

impl<'f, 'a> Run<'f, 'a> {
    fn new(film: &'f Film<'a>, key: usize) -> Option<Run<'f, 'a>> {
        Some(Run {
            film,
            decoder: Decoder::new(film)?,
            key,
            next: key,
            at: -1.0,
            held: None,
            ready: VecDeque::new(),
            ended: false,
        })
    }

    fn to(&mut self, at: f64, until: Instant) -> Option<Rgba> {
        self.at = at;
        loop {
            while let Some(frame) = self.ready.pop_front() {
                if self.held.is_some() && self.film.time_of(frame.pts) > at {
                    self.ready.push_front(frame);
                    return self.shown();
                }
                self.held = Some(frame);
            }
            if self.ended || Instant::now() >= until {
                return self.shown();
            }
            let fresh = match self.film.packet(self.next) {
                Some(packet) => self.decoder.decode(&packet),
                None => {
                    self.ended = true;
                    self.decoder.flush()
                }
            };
            self.next += 1;
            match fresh {
                Some(frames) => self.ready.extend(frames),
                None => self.ended = true,
            }
        }
    }

    fn shown(&self) -> Option<Rgba> {
        self.held
            .as_ref()
            .map(|frame| self.film.small(frame, &self.decoder))
    }
}

enum Decoder {
    H264(Box<h264::Decoder>, usize, Vec<u8>),
    Hevc(Box<hevc::Decoder>),
    Vp9(Box<vp9::Decoder>),
    Av1(Box<av1::cpu::Decoder>),
}

impl Decoder {
    fn new(film: &Film<'_>) -> Option<Decoder> {
        let threads = std::thread::available_parallelism().map_or(2, |n| n.get().min(4));
        match film.codec {
            Codec::H264 => {
                let config = mp4::AvcConfig::parse(&film.setup).ok()?;
                let mut decoder = h264::Decoder::with_threads(threads);
                decoder.set_time_base(film.base);
                let length = usize::from(config.length_size).clamp(1, 4);
                Some(Decoder::H264(
                    Box::new(decoder),
                    length,
                    config.parameter_sets_annexb(),
                ))
            }
            Codec::Hevc => {
                let mut decoder = hevc::Decoder::with_threads(threads);
                decoder.configure_hvcc(&film.setup).ok()?;
                decoder.set_time_base(film.base);
                Some(Decoder::Hevc(Box::new(decoder)))
            }
            Codec::Vp9 => {
                let mut decoder = vp9::Decoder::with_threads(threads);
                decoder.set_time_base(film.base);
                Some(Decoder::Vp9(Box::new(decoder)))
            }
            Codec::Av1 => {
                let mut decoder = av1::cpu::Decoder::with_threads(threads);
                if !film.setup.is_empty() {
                    let _ = decoder.configure(&film.setup);
                }
                decoder.set_time_base(film.base);
                Some(Decoder::Av1(Box::new(decoder)))
            }
            _ => None,
        }
    }

    fn decode(&mut self, packet: &Packet) -> Option<Vec<Frame>> {
        match self {
            Decoder::H264(decoder, length, sets) => {
                let mut data = Vec::with_capacity(packet.data.len() + sets.len() + 16);
                if packet.keyframe {
                    data.extend_from_slice(sets);
                }
                length_prefixed_to_annexb(&mut data, &packet.data, *length);
                decoder.decode(&Packet {
                    data,
                    pts: packet.pts,
                    dts: packet.dts,
                    keyframe: packet.keyframe,
                })
            }
            Decoder::Hevc(decoder) => decoder.decode(packet),
            Decoder::Vp9(decoder) => decoder.decode(packet),
            Decoder::Av1(decoder) => decoder.decode(packet),
        }
        .ok()
    }

    fn flush(&mut self) -> Option<Vec<Frame>> {
        match self {
            Decoder::H264(decoder, ..) => decoder.flush(),
            Decoder::Hevc(decoder) => decoder.flush(),
            Decoder::Vp9(decoder) => decoder.flush(),
            Decoder::Av1(decoder) => decoder.flush(),
        }
        .ok()
    }

    fn colour(&self) -> Option<(u8, bool)> {
        match self {
            Decoder::H264(decoder, ..) => decoder.color().map(|c| (c.matrix, c.full_range)),
            Decoder::Hevc(decoder) => decoder.color().map(|c| (c.matrix, c.full_range)),
            Decoder::Vp9(_) => None,
            Decoder::Av1(decoder) => decoder.sequence().map(|s| (s.matrix, s.full_range)),
        }
    }
}

fn shrunk(frame: &Frame, (matrix, full): (u8, bool)) -> Rgba {
    let (wide, high) = (frame.width.max(1), frame.height.max(1));
    let most = wide.max(high);
    let side = |v: u32| match most > SIDE {
        true => ((u64::from(v) * u64::from(SIDE) + u64::from(most) / 2) / u64::from(most)).max(1),
        false => u64::from(v),
    } as u32;
    let (w, h) = (side(wide), side(high));
    let depth = frame.format.bit_depth();
    let [y, u, v] = &frame.planes;
    let planes = [y, u, v].map(|plane| averaged(plane, depth, w as usize, h as usize));
    let (kr, kb) = match matrix {
        1 => (0.2126, 0.0722),
        5 | 6 => (0.299, 0.114),
        9 | 10 => (0.2627, 0.0593),
        _ if high >= 720 => (0.2126, 0.0722),
        _ => (0.299, 0.114),
    };
    let kg = 1.0 - kr - kb;
    let (floor, luma, chroma) = match full {
        true => (0.0, 1.0, 1.0),
        false => (16.0, 255.0 / 219.0, 255.0 / 224.0),
    };
    let mut out = Rgba::new(w, h);
    for (n, pixel) in out.data.chunks_exact_mut(4).enumerate() {
        let y = (planes[0][n] - floor) * luma;
        let cb = (planes[1][n] - 128.0) * chroma;
        let cr = (planes[2][n] - 128.0) * chroma;
        let r = y + 2.0 * (1.0 - kr) * cr;
        let b = y + 2.0 * (1.0 - kb) * cb;
        let g = (y - kr * r - kb * b) / kg;
        for (to, from) in pixel.iter_mut().zip([r, g, b, 255.0]) {
            *to = from.round().clamp(0.0, 255.0) as u8;
        }
    }
    out
}

fn averaged(plane: &pito_codecs::media::Plane, depth: u8, w: usize, h: usize) -> Vec<f32> {
    let (across, down) = (spans(plane.width, w), spans(plane.height, h));
    let wide = usize::from(depth > 8) + 1;
    let scale = 1.0 / f32::from(1u16 << (depth - 8));
    let mut out = Vec::with_capacity(w * h);
    for (top, bottom) in down {
        for &(left, right) in &across {
            let mut sum = 0u32;
            let mut count = 0u32;
            for row in top..bottom {
                let at = row * plane.stride;
                let line = plane.data.get(at + left * wide..at + right * wide);
                for sample in line.unwrap_or_default().chunks_exact(wide) {
                    sum += match *sample {
                        [low, high] => u32::from(u16::from_le_bytes([low, high])),
                        [one] => u32::from(one),
                        _ => 0,
                    };
                    count += 1;
                }
            }
            out.push(sum as f32 / count.max(1) as f32 * scale);
        }
    }
    out
}

fn spans(from: usize, to: usize) -> Vec<(usize, usize)> {
    (0..to)
        .map(|n| {
            let start = (n * from / to).min(from.saturating_sub(1));
            (start, ((n + 1) * from / to).max(start + 1))
        })
        .collect()
}

fn turned(picture: &Rgba, degrees: u16) -> Rgba {
    let (w, h) = (picture.width, picture.height);
    let mut out = match degrees {
        90 | 270 => Rgba::new(h, w),
        180 => Rgba::new(w, h),
        _ => return picture.clone(),
    };
    for y in 0..h {
        for x in 0..w {
            let (to_x, to_y) = match degrees {
                90 => (h - 1 - y, x),
                180 => (w - 1 - x, h - 1 - y),
                _ => (y, w - 1 - x),
            };
            if let Some(pixel) = picture.pixel(x, y) {
                out.put(to_x, to_y, pixel);
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCENE: &[u8] = include_bytes!("../tests/fixtures/films/scene.mp4");
    const MATROSKA: &[u8] = include_bytes!("../tests/fixtures/films/scene.mkv");
    const HEVC: &[u8] = include_bytes!("../tests/fixtures/films/hevc.mp4");
    const SHORT_CLIP: &[u8] = include_bytes!("../tests/fixtures/films/short.webm");
    const AV1: &[u8] = include_bytes!("../tests/fixtures/films/av1.mp4");
    const DARK_START: &[u8] = include_bytes!("../tests/fixtures/films/dark-start.mp4");
    const ALL_DARK: &[u8] = include_bytes!("../tests/fixtures/films/all-dark.mp4");

    fn soon() -> Instant {
        Instant::now() + Duration::from_secs(20)
    }

    fn painted(paint: impl Fn(u32, u32) -> [u8; 3]) -> Rgba {
        let mut picture = Rgba::new(64, 64);
        for y in 0..64 {
            for x in 0..64 {
                let [r, g, b] = paint(x, y);
                picture.put(x, y, [r, g, b, 255]);
            }
        }
        picture
    }

    fn size(jpeg: &[u8]) -> (u16, u16) {
        assert!(jpeg.starts_with(&[0xff, 0xd8]) && jpeg.ends_with(&[0xff, 0xd9]));
        let at = jpeg
            .windows(2)
            .position(|w| w == [0xff, 0xc0] || w == [0xff, 0xc2])
            .unwrap();
        let two = |n: usize| u16::from_be_bytes([jpeg[at + n], jpeg[at + n + 1]]);
        (two(7), two(5))
    }

    #[test]
    fn the_looks_start_at_second_five_and_a_short_clip_starts_at_its_middle() {
        assert_eq!(times(90.0), [5.0, 6.0, 7.0, 8.0, 4.0, 3.0, 2.0]);
        assert_eq!(times(6.5), [5.0, 6.0, 4.0, 3.0, 2.0]);
        assert_eq!(times(4.0)[0], 2.0);
        assert!(times(4.0).iter().all(|t| *t < 4.0));
    }

    #[test]
    fn a_dark_picture_and_one_flat_colour_are_not_good_and_a_scene_is() {
        let dark = judge(&painted(|x, _| [(x / 16) as u8; 3]));
        let flat = judge(&painted(|_, _| [180; 3]));
        let blue = judge(&painted(|_, _| [20, 40, 230]));
        let scene = judge(&painted(|x, y| [((x * 3 + y) % 256) as u8; 3]));
        let spark = judge(&painted(|x, y| [if x < 4 && y < 4 { 255 } else { 2 }; 3]));
        assert_eq!(
            [dark.good, flat.good, blue.good, spark.good, scene.good],
            [false, false, false, false, true]
        );
        assert!(scene.worth > flat.worth && flat.worth > dark.worth);
    }

    #[test]
    fn every_kind_of_film_gives_a_small_jpeg_and_its_length() {
        for (film, wide, high, seconds) in [
            (SCENE, 160, 96, 10),
            (MATROSKA, 160, 96, 10),
            (HEVC, 352, 240, 10),
            (SHORT_CLIP, 160, 96, 3),
            (AV1, 480, 270, 3),
        ] {
            let made = still(film, soon()).unwrap();
            assert_eq!(size(&made.jpeg), (wide, high));
            assert_eq!(made.seconds, Some(seconds));
            assert!(made.jpeg.len() <= AIM);
        }
    }

    #[test]
    fn a_dark_start_is_passed_over() {
        let film = Film::open(DARK_START).unwrap();
        let first = film.key_picture(film.key_near(4.0).unwrap()).unwrap();
        assert!(!judge(&first).good, "second four is still black");
        assert!(judge(&choose(&film, soon()).unwrap()).good);
    }

    #[test]
    fn an_all_dark_film_gives_the_best_of_what_was_looked_at() {
        let film = Film::open(ALL_DARK).unwrap();
        let chosen = judge(&choose(&film, soon()).unwrap());
        assert!(!chosen.good);
        let black = judge(&film.key_picture(0).unwrap());
        assert!(chosen.worth > black.worth, "{chosen:?} beats {black:?}");
        assert!(still(ALL_DARK, soon()).is_some());
    }

    #[test]
    fn a_clip_with_no_key_picture_near_its_middle_is_read_up_to_it() {
        let film = Film::open(SHORT_CLIP).unwrap();
        assert_eq!(film.key_near(1.5), None);
        let mut run = Run::new(&film, film.key_before(1.5)).unwrap();
        run.to(1.5, soon()).unwrap();
        let shown = film.time_of(run.held.as_ref().unwrap().pts);
        assert!((shown - 1.5).abs() < 0.26, "{shown}");
    }

    #[test]
    fn a_broken_or_unknown_file_gives_nothing_and_ends() {
        assert_eq!(still(b"", soon()), None);
        assert_eq!(still(b"not a film at all", soon()), None);
        assert_eq!(still(&[0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3], soon()), None);
        for film in [SCENE, HEVC, MATROSKA, SHORT_CLIP, AV1] {
            for part in [2, 6, 11] {
                let _ = still(&film[..film.len() * part / 12], soon());
            }
            let mut torn = film.to_vec();
            for at in (64..torn.len()).step_by(97) {
                torn[at] ^= 0x5a;
            }
            let making = begin("video/mp4", &torn).unwrap();
            let _ = making.wait();
        }
        assert!(begin("image/png", SCENE).is_none());
    }

    #[test]
    fn past_its_time_the_first_look_is_kept() {
        let late = Instant::now();
        assert!(still(SCENE, late).is_some());
    }

    #[test]
    fn a_film_filmed_on_its_side_stands_up() {
        let mut picture = Rgba::new(3, 2);
        picture.put(0, 0, [9, 0, 0, 255]);
        let red = |p: &Rgba, x, y| p.pixel(x, y).map(|v| v[0]);
        let right = turned(&picture, 90);
        assert_eq!(
            (right.width, right.height, red(&right, 1, 0)),
            (2, 3, Some(9))
        );
        let over = turned(&picture, 180);
        assert_eq!(red(&over, 2, 1), Some(9));
        let left = turned(&picture, 270);
        assert_eq!((left.width, left.height, red(&left, 0, 2)), (2, 3, Some(9)));
    }

    #[test]
    fn a_large_picture_is_made_small_and_ten_bits_read_as_eight() {
        let plane = |width: usize, height: usize, value: u16| pito_codecs::media::Plane {
            data: value.to_le_bytes().repeat(width * height),
            stride: width * 2,
            width,
            height,
        };
        let frame = Frame {
            format: pito_codecs::media::PixelFormat::Yuv420p10,
            width: 1920,
            height: 1080,
            pts: 0,
            time_base: TimeBase::new(1, 1000),
            planes: [
                plane(1920, 1080, 940),
                plane(960, 540, 512),
                plane(960, 540, 512),
            ],
        };
        let small = shrunk(&frame, (1, false));
        assert_eq!((small.width, small.height), (480, 270));
        assert_eq!(small.pixel(100, 100), Some([255, 255, 255, 255]));
    }
}
