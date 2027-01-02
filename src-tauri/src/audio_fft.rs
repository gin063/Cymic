use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::SampleFormat;
use rustfft::{num_complex::Complex, FftPlanner};
use serde::Serialize;
use std::f32::consts::PI;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};

const FFT_SIZE: usize = 2048;
const BAND_COUNT: usize = 32;

static ISO_BAND_TRIM: [f32; BAND_COUNT] = [
    0.99932, 1.00105, 1.00081, 1.00034, 1.00026, 0.99990, 0.99895, 0.99933,
    1.00108, 1.00069, 1.00098, 1.00021, 0.99998, 0.99954, 0.99953, 1.00048,
    1.00024, 1.00127, 1.00054, 0.99971, 0.99954, 0.99885, 1.00106, 1.00082,
    1.00030, 1.00049, 0.99945, 0.99934, 0.99915, 1.00105, 1.00071, 1.00063,
];

#[derive(Debug, Clone, Serialize)]
pub struct SpectrumPayload {
    pub bins: Vec<f32>,
    pub bass_energy: f32,
    pub overall_energy: f32,
}

fn push_mono_samples(ring: &Arc<Mutex<Vec<f32>>>, mono_iter: impl ExactSizeIterator<Item = f32>) {
    if let Ok(mut buf) = ring.try_lock() {
        let count = mono_iter.len();
        if count >= FFT_SIZE {
            let skip = count - FFT_SIZE;
            for (i, sample) in mono_iter.skip(skip).enumerate() {
                buf[i] = sample;
            }
        } else if count > 0 {
            buf.rotate_left(count);
            let offset = FFT_SIZE - count;
            for (i, sample) in mono_iter.enumerate() {
                buf[offset + i] = sample;
            }
        }
    }
}

/// Precomputes exact musical logarithmic FFT bin ranges spanning 55 Hz .. 11,500 Hz
/// so lows (left), vocals/mids (center), and highs/cymbals (right) distribute evenly across all 32 bands.
fn build_musical_band_ranges(sample_rate: f32) -> Vec<(usize, usize)> {
    let nyquist = (sample_rate * 0.5).max(12_000.0);
    let f_min = 55.0_f32;
    let f_max = 11_500.0_f32.min(nyquist * 0.92);
    let bin_hz = sample_rate / FFT_SIZE as f32;
    let half = FFT_SIZE / 2;

    let mut ranges = Vec::with_capacity(BAND_COUNT);
    let mut prev_end = 1usize;

    for b in 0..BAND_COUNT {
        let t0 = b as f32 / BAND_COUNT as f32;
        let t1 = (b + 1) as f32 / BAND_COUNT as f32;
        let freq0 = f_min * (f_max / f_min).powf(t0);
        let freq1 = f_min * (f_max / f_min).powf(t1);

        let start = ((freq0 / bin_hz).floor() as usize).max(prev_end).min(half - 1);
        let end = ((freq1 / bin_hz).ceil() as usize)
            .max(start + 1)
            .min(half);
        ranges.push((start, end));
        prev_end = start.max(1);
    }
    ranges
}

fn open_loopback_stream(
    host: &cpal::Host,
    ring: &Arc<Mutex<Vec<f32>>>,
    stream_dead: &Arc<AtomicBool>,
    last_callback_ms: &Arc<AtomicU64>,
    worker_start: Instant,
) -> Option<(cpal::Stream, f32, String)> {
    let device = host.default_output_device()?;
    let device_name = device.name().unwrap_or_default();
    let supported_cfg = device.default_output_config().ok()?;

    let sample_rate = supported_cfg.sample_rate().0 as f32;
    let channels = (supported_cfg.channels() as usize).max(1);
    let sample_format = supported_cfg.sample_format();
    let stream_cfg: cpal::StreamConfig = supported_cfg.into();

    stream_dead.store(false, Ordering::Release);

    let ring_w = Arc::clone(ring);
    let dead_flag = Arc::clone(stream_dead);
    let cb_ms = Arc::clone(last_callback_ms);
    let stream_res = match sample_format {
        SampleFormat::F32 => device.build_input_stream(
            &stream_cfg,
            move |data: &[f32], _| {
                cb_ms.store(worker_start.elapsed().as_millis() as u64, Ordering::Relaxed);
                let frames = data.len() / channels;
                // Mix stereo to mono so panned instruments on L or R always register cleanly
                push_mono_samples(
                    &ring_w,
                    (0..frames).map(|f| {
                        let base = f * channels;
                        if channels >= 2 {
                            0.5 * (data[base] + data[base + 1])
                        } else {
                            data[base]
                        }
                    }),
                );
            },
            move |_| {
                dead_flag.store(true, Ordering::Release);
            },
            None,
        ),
        SampleFormat::I16 => device.build_input_stream(
            &stream_cfg,
            move |data: &[i16], _| {
                cb_ms.store(worker_start.elapsed().as_millis() as u64, Ordering::Relaxed);
                let frames = data.len() / channels;
                push_mono_samples(
                    &ring_w,
                    (0..frames).map(|f| {
                        let base = f * channels;
                        let inv = 1.0 / i16::MAX as f32;
                        if channels >= 2 {
                            0.5 * (data[base] as f32 + data[base + 1] as f32) * inv
                        } else {
                            data[base] as f32 * inv
                        }
                    }),
                );
            },
            move |_| {
                dead_flag.store(true, Ordering::Release);
            },
            None,
        ),
        SampleFormat::U16 => device.build_input_stream(
            &stream_cfg,
            move |data: &[u16], _| {
                cb_ms.store(worker_start.elapsed().as_millis() as u64, Ordering::Relaxed);
                let frames = data.len() / channels;
                push_mono_samples(
                    &ring_w,
                    (0..frames).map(|f| {
                        let base = f * channels;
                        let norm = |s: u16| (s as f32 / u16::MAX as f32) * 2.0 - 1.0;
                        if channels >= 2 {
                            0.5 * (norm(data[base]) + norm(data[base + 1]))
                        } else {
                            norm(data[base])
                        }
                    }),
                );
            },
            move |_| {
                dead_flag.store(true, Ordering::Release);
            },
            None,
        ),
        _ => return None,
    };

    let stream = stream_res.ok()?;
    stream.play().ok()?;
    Some((stream, sample_rate, device_name))
}

/// Captures system playback audio via WASAPI Loopback (`cpal`) supporting F32/I16/U16 devices
/// and emits 32 musically balanced logarithmic FFT bands at ~60fps with smooth studio AGC.
/// Auto-recovers transparently after Windows sleep/wake, long idle WASAPI handle invalidation,
/// or default playback device switching (speakers / headphones / HDMI monitor).
pub fn spawn_audio_spectrum_worker(
    app: AppHandle,
    island_visible: Arc<AtomicBool>,
    media_playing: Arc<AtomicBool>,
    builtin_playing: Arc<AtomicBool>,
) {
    std::thread::spawn(move || {
        let host = cpal::default_host();
        let worker_start = Instant::now();
        let ring = Arc::new(Mutex::new(vec![0.0f32; FFT_SIZE]));
        let stream_dead = Arc::new(AtomicBool::new(false));
        let last_callback_ms = Arc::new(AtomicU64::new(0));

        let mut planner = FftPlanner::<f32>::new();
        let fft = planner.plan_fft_forward(FFT_SIZE);
        let hann: Vec<f32> = (0..FFT_SIZE)
            .map(|i| 0.5 * (1.0 - (2.0 * PI * i as f32 / (FFT_SIZE - 1) as f32).cos()))
            .collect();

        let mut smoothed = vec![0.0f32; BAND_COUNT];
        let mut raw_bands = vec![0.0f32; BAND_COUNT];
        let mut spatial = vec![0.0f32; BAND_COUNT];
        let mut complex_buf = vec![Complex { re: 0.0f32, im: 0.0f32 }; FFT_SIZE];
        let mut agc_peak: f32 = 0.08;
        let mut last_rebuild_ms: u64 = 0;

        loop {
            let Some((stream, sample_rate, active_device_name)) = open_loopback_stream(
                &host,
                &ring,
                &stream_dead,
                &last_callback_ms,
                worker_start,
            ) else {
                std::thread::sleep(Duration::from_millis(1500));
                continue;
            };

            let band_ranges = build_musical_band_ranges(sample_rate);
            let mut silent_frames = 0u32;
            let mut emitted_zero = false;
            let mut was_hidden = false;
            let mut last_health_check_ms = worker_start.elapsed().as_millis() as u64;
            let mut playing_since_ms: Option<u64> = None;

            loop {
                if !island_visible.load(Ordering::Relaxed) {
                    was_hidden = true;
                    std::thread::sleep(Duration::from_millis(120));
                    continue;
                }
                let woke_from_hide = was_hidden;
                was_hidden = false;

                std::thread::sleep(Duration::from_millis(if emitted_zero { 72 } else { 16 }));

                let now_ms = worker_start.elapsed().as_millis() as u64;

                // 1. Immediate recovery when Windows fires AUDCLNT_E_DEVICE_INVALIDATED / stream error
                if stream_dead.load(Ordering::Acquire) {
                    last_rebuild_ms = now_ms;
                    break;
                }

                // Track how long audio has been actively playing for silent-stall detection
                if media_playing.load(Ordering::Relaxed)
                    || builtin_playing.load(Ordering::Relaxed)
                {
                    playing_since_ms.get_or_insert(now_ms);
                } else {
                    playing_since_ms = None;
                }

                // 2. Periodic (every 2.5s) or wake-from-hide health check:
                //    - Detects default output device switches (speakers <-> headphones <-> HDMI)
                //    - Detects zombie WASAPI loopback handles after long idle / Modern Standby
                if woke_from_hide || now_ms.saturating_sub(last_health_check_ms) >= 2500 {
                    last_health_check_ms = now_ms;

                    if let Some(cur_name) = host
                        .default_output_device()
                        .and_then(|d| d.name().ok())
                        .filter(|n| !n.is_empty())
                    {
                        if cur_name != active_device_name {
                            last_rebuild_ms = now_ms;
                            break;
                        }
                    }

                    if let Some(since) = playing_since_ms {
                        let last_cb = last_callback_ms.load(Ordering::Relaxed);
                        let playing_for_ms = now_ms.saturating_sub(since);
                        let cb_stale_ms = now_ms.saturating_sub(last_cb);
                        let since_rebuild_ms = now_ms.saturating_sub(last_rebuild_ms);
                        // Music has been playing >=3.5s on local audio, yet WASAPI delivered 0 packets
                        // in >=3.5s -> stale loopback handle after long idle; rebuild with 6s cooldown.
                        if playing_for_ms >= 3500 && cb_stale_ms >= 3500 && since_rebuild_ms >= 6000 {
                            last_rebuild_ms = now_ms;
                            break;
                        }
                    }
                }

                let mut input_peak = 0.0f32;
                let last_cb = last_callback_ms.load(Ordering::Relaxed);
                let audio_stalled = last_cb == 0 || now_ms.saturating_sub(last_cb) > 120;
                {
                    let Ok(mut samples) = ring.lock() else { continue };
                    // Windows WASAPI loopback stops firing callbacks during total silence (e.g. when
                    // Spotify Desktop closes). Clear stale samples after 120ms so smoothed bars decay
                    // smoothly to 0 instead of freezing on the final frame forever!
                    if audio_stalled {
                        samples.fill(0.0);
                    }
                    for &s in samples.iter() {
                        let a = s.abs();
                        if a > input_peak {
                            input_peak = a;
                        }
                    }
                    if input_peak < 0.00035 && emitted_zero {
                        // Pure silence while paused: skip 2048-FFT & IPC completely (0% CPU/GPU)
                        continue;
                    }
                    for i in 0..FFT_SIZE {
                        complex_buf[i] = Complex {
                            re: samples[i] * hann[i],
                            im: 0.0,
                        };
                    }
                }

                fft.process(&mut complex_buf);

                let mut frame_max = 0.0f32;
                let norm_div = FFT_SIZE as f32 * 0.22;

                for (band, &(start, end)) in band_ranges.iter().enumerate() {
                    // RMS-weighted peak blend inside each musical band for smooth, rich density
                    let mut sum_sq = 0.0f32;
                    let mut peak = 0.0f32;
                    let n = (end - start).max(1) as f32;
                    for k in start..end {
                        let mag = complex_buf[k].norm() / norm_div;
                        sum_sq += mag * mag;
                        if mag > peak {
                            peak = mag;
                        }
                    }
                    let rms = (sum_sq / n).sqrt();
                    let energy = peak * 0.65 + rms * 0.35;

                    // Pink-noise musical tilt compensation (+10..12 dB rise from bass to treble)
                    // so mids and crisp highs dance evenly alongside low-end bass kicks
                    let ratio = band as f32 / (BAND_COUNT - 1) as f32;
                    let tilt = 0.68 + 2.4 * ratio.powf(1.25);
                    let weighted = energy * tilt * ISO_BAND_TRIM[band];

                    raw_bands[band] = weighted;
                    if weighted > frame_max {
                        frame_max = weighted;
                    }
                }

                // Subtle 3-tap spatial smoothing keeps visual contour cohesive without muddying peaks
                for b in 0..BAND_COUNT {
                    let left = raw_bands[b.saturating_sub(1)];
                    let mid = raw_bands[b];
                    let right = raw_bands[(b + 1).min(BAND_COUNT - 1)];
                    spatial[b] = left * 0.16 + mid * 0.68 + right * 0.16;
                }

                // Smooth studio AGC with clean silence gate
                if frame_max > 0.0022 {
                    if frame_max > agc_peak {
                        agc_peak += (frame_max - agc_peak) * 0.26;
                    } else {
                        agc_peak = (agc_peak * 0.992).max(frame_max).max(0.012);
                    }
                } else {
                    agc_peak = (agc_peak * 0.985).max(0.025);
                }

                let mut sum = 0.0f32;
                let mut bass_sum = 0.0f32;

                for band in 0..BAND_COUNT {
                    let target = if frame_max <= 0.0022 {
                        0.0
                    } else {
                        let norm = (spatial[band] / agc_peak.max(0.012)).clamp(0.0, 1.5);
                        // Perceptual compression curve: lively dynamics across lows, mids, and highs
                        (norm.powf(0.68) * 0.96).clamp(0.0, 1.0)
                    };

                    let alpha = if target > smoothed[band] { 0.62 } else { 0.24 };
                    smoothed[band] += (target - smoothed[band]) * alpha;

                    sum += smoothed[band];
                    if band < 6 {
                        bass_sum += smoothed[band];
                    }
                }

                let overall = (sum / BAND_COUNT as f32).clamp(0.0, 1.0);
                if overall < 0.0008 && input_peak < 0.00035 {
                    silent_frames = silent_frames.saturating_add(1);
                    if silent_frames > 28 {
                        if !emitted_zero {
                            emitted_zero = true;
                            let _ = app.emit(
                                "media://spectrum",
                                SpectrumPayload {
                                    bins: vec![0.0; BAND_COUNT],
                                    bass_energy: 0.0,
                                    overall_energy: 0.0,
                                },
                            );
                        }
                        continue;
                    }
                } else {
                    silent_frames = 0;
                    emitted_zero = false;
                }

                let payload = SpectrumPayload {
                    bins: smoothed.clone(),
                    bass_energy: (bass_sum / 6.0).clamp(0.0, 1.0),
                    overall_energy: overall,
                };
                let _ = app.emit("media://spectrum", payload);
            }

            // Explicitly release stale WASAPI stream & clear ring before rebuilding
            drop(stream);
            if let Ok(mut buf) = ring.lock() {
                buf.fill(0.0);
            }
            std::thread::sleep(Duration::from_millis(250));
        }
    });
}
