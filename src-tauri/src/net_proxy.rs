//! Live system proxy detection and hot-reload helper for Windows & env proxies.
//!
//! Why a dedicated helper instead of relying solely on `reqwest`'s `system-proxy`:
//! 1. Windows `ProxyServer` registry values frequently use `http=127.0.0.1:7897;https=127.0.0.1:7897`
//!    or `socks=127.0.0.1:10808`. WinINet's `https=` key specifies the *target* protocol (still
//!    spoken over plain HTTP CONNECT to the local proxy), whereas `hyper-util`'s built-in parser
//!    turns `https=` into an `https://` TLS-to-proxy URI (failing against Clash/v2rayN) and rejects
//!    the `socks://` scheme.
//! 2. `reqwest::Client` snapshots proxy config once at `.build()`. Tracking a lightweight
//!    `ProxySnapshot` lets long-lived clients (`SpotifyByokClient`, `LyricsCache`) detect proxy
//!    toggles within 2 seconds (or immediately on network error) without restarting Cymic.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr, TcpStream};
use std::time::Duration;

/// Unified user-facing message when Spotify cloud endpoints are unreachable.
pub const SPOTIFY_NET_ERR_MSG: &str = "无法连接 Spotify 服务器，请检查网络或代理";

/// Minimum interval between routine registry polls while requests are succeeding.
pub const PROXY_POLL_INTERVAL: Duration = Duration::from_secs(2);

/// Fast connect timeout for local loopback proxy port liveness probes (`127.0.0.1` / `localhost`).
/// A closed local port returns `WSAECONNREFUSED` in <1ms; 80ms is only an upper bound.
const LOOPBACK_PROBE_TIMEOUT: Duration = Duration::from_millis(80);

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ProxySnapshot {
    pub enabled: bool,
    pub raw_server: String,
    pub raw_override: String,
    pub env_http: String,
    pub env_https: String,
    pub env_all: String,
    pub env_no: String,
    /// Effective routes after filtering out dead loopback proxies (participates in `Eq` so
    /// starting/stopping a local proxy app with static env vars triggers automatic Client rebuild).
    pub live_routes: Option<ParsedProxyRoutes>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ParsedProxyRoutes {
    pub all: Option<String>,
    pub http: Option<String>,
    pub https: Option<String>,
    pub no_proxy: String,
}

impl ProxySnapshot {
    /// Captures current process env proxy variables + Windows `Internet Settings` registry keys.
    pub fn capture() -> Self {
        let env_http = read_env_ci("HTTP_PROXY");
        let env_https = read_env_ci("HTTPS_PROXY");
        let env_all = read_env_ci("ALL_PROXY");
        let env_no = read_env_ci("NO_PROXY");

        #[cfg(target_os = "windows")]
        let (enabled, raw_server, raw_override) = read_windows_internet_settings();

        #[cfg(not(target_os = "windows"))]
        let (enabled, raw_server, raw_override) = (false, String::new(), String::new());

        let mut snap = Self {
            enabled,
            raw_server,
            raw_override,
            env_http,
            env_https,
            env_all,
            env_no,
            live_routes: None,
        };
        snap.live_routes = Some(snap.resolve_live_routes());
        snap
    }

    /// Resolves proxy routes and drops any loopback proxy (`127.0.0.1` / `localhost` / `[::1]`)
    /// whose port is not currently listening — preventing stale `HTTP_PROXY` env vars from
    /// blackholing direct connections when the proxy app is closed.
    pub fn resolve_live_routes(&self) -> ParsedProxyRoutes {
        let mut routes = self.resolve_routes();
        let mut probed: Vec<(SocketAddr, bool)> = Vec::new();
        let mut is_usable = |url: &str| -> bool {
            let Some(addr) = parse_loopback_proxy_addr(url) else {
                // Non-loopback remote/LAN proxy: trust configuration without probing
                return true;
            };
            if let Some((_, alive)) = probed.iter().find(|(a, _)| *a == addr) {
                return *alive;
            }
            let alive = TcpStream::connect_timeout(&addr, LOOPBACK_PROBE_TIMEOUT).is_ok();
            probed.push((addr, alive));
            alive
        };

        if let Some(ref u) = routes.http {
            if !is_usable(u) {
                routes.http = None;
            }
        }
        if let Some(ref u) = routes.https {
            if !is_usable(u) {
                routes.https = None;
            }
        }
        if let Some(ref u) = routes.all {
            if !is_usable(u) {
                routes.all = None;
            }
        }
        routes
    }

    pub fn resolve_routes(&self) -> ParsedProxyRoutes {
        let mut routes = ParsedProxyRoutes::default();

        // 1. Explicit environment variables take precedence (standard convention)
        if !self.env_all.is_empty() {
            routes.all = normalize_proxy_url(&self.env_all, "http");
        }
        if !self.env_http.is_empty() {
            routes.http = normalize_proxy_url(&self.env_http, "http");
        }
        if !self.env_https.is_empty() {
            routes.https = normalize_proxy_url(&self.env_https, "http");
        }

        // 2. Windows system proxy settings fill any unspecified protocol slot
        if self.enabled && !self.raw_server.trim().is_empty() {
            let win = parse_windows_proxy_server(&self.raw_server);
            if routes.all.is_none() {
                routes.all = win.all;
            }
            if routes.http.is_none() {
                routes.http = win.http;
            }
            if routes.https.is_none() {
                routes.https = win.https;
            }
        }

        // 3. Merge NO_PROXY + Windows ProxyOverride + loopback bypass (never proxy OAuth callback)
        let mut bypass_parts: Vec<String> = vec![
            "localhost".to_string(),
            "127.0.0.1".to_string(),
            "::1".to_string(),
        ];
        let mut push_unique = |item: String| {
            if !item.is_empty() && !bypass_parts.iter().any(|x| x.eq_ignore_ascii_case(&item)) {
                bypass_parts.push(item);
            }
        };
        if !self.env_no.trim().is_empty() {
            for part in self.env_no.split([',', ';']) {
                push_unique(part.trim().to_string());
            }
        }
        if self.enabled && !self.raw_override.trim().is_empty() {
            for part in normalize_windows_override(&self.raw_override) {
                push_unique(part);
            }
        }
        routes.no_proxy = bypass_parts.join(",");
        routes
    }
}

/// Applies the current system/environment proxy snapshot onto a `reqwest::ClientBuilder`.
/// Always starts with `.no_proxy()` so turning the system proxy OFF cleanly reverts to direct.
pub fn apply_system_proxy(
    builder: reqwest::ClientBuilder,
) -> (reqwest::ClientBuilder, ProxySnapshot) {
    let snapshot = ProxySnapshot::capture();
    let builder = apply_proxy_snapshot(builder, &snapshot);
    (builder, snapshot)
}

pub fn apply_proxy_snapshot(
    builder: reqwest::ClientBuilder,
    snapshot: &ProxySnapshot,
) -> reqwest::ClientBuilder {
    let routes = snapshot
        .live_routes
        .clone()
        .unwrap_or_else(|| snapshot.resolve_live_routes());
    let mut builder = builder.no_proxy();
    let no_proxy = reqwest::NoProxy::from_string(&routes.no_proxy);

    if let Some(ref url) = routes.http {
        if let Ok(p) = reqwest::Proxy::http(url) {
            builder = builder.proxy(p.no_proxy(no_proxy.clone()));
        }
    }
    if let Some(ref url) = routes.https {
        if let Ok(p) = reqwest::Proxy::https(url) {
            builder = builder.proxy(p.no_proxy(no_proxy.clone()));
        }
    }
    if routes.http.is_none() || routes.https.is_none() {
        if let Some(ref url) = routes.all {
            if let Ok(p) = reqwest::Proxy::all(url) {
                builder = builder.proxy(p.no_proxy(no_proxy));
            }
        }
    }
    builder
}

/// Returns `true` when `reqwest::Error` represents a network / TLS / DNS / proxy / timeout failure.
pub fn is_network_error(err: &reqwest::Error) -> bool {
    err.is_connect() || err.is_timeout() || err.is_request()
}

/// Formats a `reqwest::Error` into a clean user-facing message for Spotify endpoints.
pub fn format_spotify_network_err(err: &reqwest::Error) -> String {
    if is_network_error(err) {
        SPOTIFY_NET_ERR_MSG.to_string()
    } else {
        err.to_string()
    }
}

fn read_env_ci(upper: &str) -> String {
    std::env::var(upper)
        .ok()
        .filter(|v| !v.trim().is_empty())
        .or_else(|| {
            std::env::var(upper.to_ascii_lowercase())
                .ok()
                .filter(|v| !v.trim().is_empty())
        })
        .unwrap_or_default()
        .trim()
        .to_string()
}

fn normalize_proxy_url(raw: &str, default_scheme: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return None;
    }
    if trimmed.contains("://") {
        // Map bare `socks://` to `socks5h://` so reqwest accepts it and resolves DNS remotely
        if let Some(rest) = trimmed.strip_prefix("socks://") {
            return Some(format!("socks5h://{}", rest));
        }
        return Some(trimmed.to_string());
    }
    Some(format!("{}://{}", default_scheme, trimmed))
}

/// Parses Windows `Internet Settings\ProxyServer` string.
///
/// Supported Windows formats:
/// - `127.0.0.1:7897` (Clash Verge / Clash for Windows / Mihomo) -> `all = http://127.0.0.1:7897`
/// - `http=127.0.0.1:7897;https=127.0.0.1:7897` (v2rayN / WinINet) -> both use `http://` CONNECT
/// - `socks=127.0.0.1:10808` -> `all = socks5h://127.0.0.1:10808` (remote DNS via SOCKS5)
/// - `http://127.0.0.1:7897` or `socks5://127.0.0.1:10808` -> preserved
pub fn parse_windows_proxy_server(raw: &str) -> ParsedProxyRoutes {
    let mut routes = ParsedProxyRoutes::default();
    for entry in raw.split(';').map(str::trim).filter(|s| !s.is_empty()) {
        // Explicit full URL without `proto=addr` prefix (e.g. `http://127.0.0.1:7897`)
        if entry.contains("://") && !entry.split("://").next().unwrap_or("").contains('=') {
            routes.all = normalize_proxy_url(entry, "http");
            continue;
        }
        let Some((proto, addr)) = entry.split_once('=') else {
            routes.all = normalize_proxy_url(entry, "http");
            continue;
        };
        let proto_lc = proto.trim().to_ascii_lowercase();
        let addr_trim = addr.trim();
        if addr_trim.is_empty() {
            continue;
        }
        match proto_lc.as_str() {
            "http" => {
                routes.http = normalize_proxy_url(addr_trim, "http");
            }
            "https" => {
                // In WinINet `https=host:port`, the proxy itself speaks plain HTTP CONNECT unless
                // an explicit `https://` scheme is given inside `addr`.
                routes.https = normalize_proxy_url(addr_trim, "http");
            }
            "socks" | "socks5" => {
                routes.all = normalize_proxy_url(addr_trim, "socks5h");
            }
            "socks4" => {
                routes.all = normalize_proxy_url(addr_trim, "socks4");
            }
            _ => {}
        }
    }
    routes
}

fn ipv4_wildcard_to_cidr(value: &str) -> Option<String> {
    let parts: Vec<&str> = value.split('.').collect();
    let wildcard = parts.iter().position(|p| *p == "*")?;
    if wildcard == 0 || wildcard > 3 || parts[wildcard..].iter().any(|p| *p != "*") {
        return None;
    }
    let mut octets = [0u8; 4];
    for (i, part) in parts[..wildcard].iter().enumerate() {
        octets[i] = part.parse().ok()?;
    }
    Some(format!(
        "{}.{}.{}.{}/{}",
        octets[0],
        octets[1],
        octets[2],
        octets[3],
        wildcard * 8
    ))
}

fn normalize_windows_override(raw: &str) -> Vec<String> {
    let mut out = Vec::new();
    for entry in raw.split([';', ',']).map(str::trim).filter(|s| !s.is_empty()) {
        if entry.eq_ignore_ascii_case("<local>") {
            continue;
        }
        if let Some(cidr) = ipv4_wildcard_to_cidr(entry) {
            out.push(cidr);
            continue;
        }
        let cleaned = entry.trim_start_matches("*.");
        if !cleaned.is_empty() && !cleaned.contains('*') {
            out.push(cleaned.to_string());
        }
    }
    out
}

#[cfg(target_os = "windows")]
fn read_windows_internet_settings() -> (bool, String, String) {
    use windows::core::PCWSTR;
    use windows::Win32::System::Registry::{
        RegCloseKey, RegOpenKeyExW, RegQueryValueExW, HKEY, HKEY_CURRENT_USER, KEY_READ,
        REG_DWORD, REG_EXPAND_SZ, REG_SZ, REG_VALUE_TYPE,
    };

    fn to_wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(std::iter::once(0)).collect()
    }

    fn query_u32(hkey: HKEY, name: &str) -> Option<u32> {
        let wname = to_wide(name);
        let mut ty = REG_VALUE_TYPE(0);
        let mut val: u32 = 0;
        let mut len = std::mem::size_of::<u32>() as u32;
        let status = unsafe {
            RegQueryValueExW(
                hkey,
                PCWSTR(wname.as_ptr()),
                None,
                Some(&mut ty),
                Some(&mut val as *mut u32 as *mut u8),
                Some(&mut len),
            )
        };
        if status.is_ok() && ty == REG_DWORD {
            Some(val)
        } else {
            None
        }
    }

    fn query_string(hkey: HKEY, name: &str) -> Option<String> {
        let wname = to_wide(name);
        let mut ty = REG_VALUE_TYPE(0);
        let mut len: u32 = 0;
        let probe = unsafe {
            RegQueryValueExW(
                hkey,
                PCWSTR(wname.as_ptr()),
                None,
                Some(&mut ty),
                None,
                Some(&mut len),
            )
        };
        if probe.is_err() || len == 0 || (ty != REG_SZ && ty != REG_EXPAND_SZ) {
            return None;
        }
        let mut buf: Vec<u16> = vec![0u16; (len as usize / 2) + 1];
        let mut byte_len = (buf.len() * 2) as u32;
        let status = unsafe {
            RegQueryValueExW(
                hkey,
                PCWSTR(wname.as_ptr()),
                None,
                Some(&mut ty),
                Some(buf.as_mut_ptr() as *mut u8),
                Some(&mut byte_len),
            )
        };
        if status.is_err() {
            return None;
        }
        let end = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
        Some(String::from_utf16_lossy(&buf[..end]).trim().to_string())
    }

    let subkey = to_wide("Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings");
    let mut hkey = HKEY::default();
    let opened = unsafe {
        RegOpenKeyExW(
            HKEY_CURRENT_USER,
            PCWSTR(subkey.as_ptr()),
            0,
            KEY_READ,
            &mut hkey,
        )
    };
    if opened.is_err() {
        return (false, String::new(), String::new());
    }

    let enabled = query_u32(hkey, "ProxyEnable").unwrap_or(0) != 0;
    let server = query_string(hkey, "ProxyServer").unwrap_or_default();
    let override_str = query_string(hkey, "ProxyOverride").unwrap_or_default();
    unsafe {
        let _ = RegCloseKey(hkey);
    }
    (enabled, server, override_str)
}

fn parse_loopback_proxy_addr(proxy_url: &str) -> Option<SocketAddr> {
    let trimmed = proxy_url.trim();
    let after_scheme = trimmed
        .split_once("://")
        .map(|(_, rest)| rest)
        .unwrap_or(trimmed);
    let authority = after_scheme.split('/').next().unwrap_or(after_scheme);
    let host_port = authority
        .rsplit_once('@')
        .map(|(_, hp)| hp)
        .unwrap_or(authority);

    if let Some(rest) = host_port.strip_prefix("[::1]:") {
        let port = rest.parse::<u16>().ok()?;
        return Some(SocketAddr::new(IpAddr::V6(Ipv6Addr::LOCALHOST), port));
    }
    let (host, port_str) = host_port.rsplit_once(':')?;
    let port = port_str.parse::<u16>().ok()?;
    if host.eq_ignore_ascii_case("localhost") || host == "127.0.0.1" {
        return Some(SocketAddr::new(IpAddr::V4(Ipv4Addr::LOCALHOST), port));
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    #[test]
    fn parses_clash_bare_host_port() {
        let r = parse_windows_proxy_server("127.0.0.1:7897");
        assert_eq!(r.all.as_deref(), Some("http://127.0.0.1:7897"));
        assert_eq!(r.http, None);
        assert_eq!(r.https, None);
    }

    #[test]
    fn parses_wininet_per_protocol_with_http_connect() {
        let r = parse_windows_proxy_server("http=127.0.0.1:7897;https=127.0.0.1:7897");
        assert_eq!(r.http.as_deref(), Some("http://127.0.0.1:7897"));
        // Must stay `http://` (plain HTTP CONNECT to local proxy), NOT `https://`
        assert_eq!(r.https.as_deref(), Some("http://127.0.0.1:7897"));
        assert_eq!(r.all, None);
    }

    #[test]
    fn parses_socks_as_socks5h() {
        let r = parse_windows_proxy_server("socks=127.0.0.1:10808");
        assert_eq!(r.all.as_deref(), Some("socks5h://127.0.0.1:10808"));
    }

    #[test]
    fn normalizes_windows_proxy_override() {
        let snap = ProxySnapshot {
            enabled: true,
            raw_server: "127.0.0.1:7897".to_string(),
            raw_override: "localhost;127.*;10.*;*.local;<local>".to_string(),
            ..Default::default()
        };
        let routes = snap.resolve_routes();
        assert!(routes.no_proxy.contains("127.0.0.1"));
        assert!(routes.no_proxy.contains("127.0.0.0/8"));
        assert!(routes.no_proxy.contains("10.0.0.0/8"));
        assert!(routes.no_proxy.contains("local"));
        assert!(!routes.no_proxy.contains("<local>"));
    }

    #[test]
    fn disabled_proxy_ignores_saved_server() {
        let snap = ProxySnapshot {
            enabled: false,
            raw_server: "127.0.0.1:7897".to_string(),
            ..Default::default()
        };
        let routes = snap.resolve_routes();
        assert_eq!(routes.all, None);
        assert_eq!(routes.http, None);
        assert_eq!(routes.https, None);
    }

    #[test]
    fn client_routes_through_configured_system_proxy() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let addr = listener.local_addr().unwrap();

            let server = tokio::spawn(async move {
                loop {
                    let (mut sock, _) = listener.accept().await.unwrap();
                    let mut buf = [0u8; 1024];
                    let n = sock.read(&mut buf).await.unwrap();
                    if n == 0 {
                        // Ignore empty TCP liveness probe connection
                        continue;
                    }
                    let req = String::from_utf8_lossy(&buf[..n]).to_string();
                    let resp = "HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok";
                    sock.write_all(resp.as_bytes()).await.unwrap();
                    return req;
                }
            });

            let snap = ProxySnapshot {
                enabled: true,
                raw_server: format!("http={};https={}", addr, addr),
                raw_override: "localhost;127.*".to_string(),
                ..Default::default()
            };
            let client = apply_proxy_snapshot(
                reqwest::Client::builder().timeout(Duration::from_secs(3)),
                &snap,
            )
            .build()
            .unwrap();

            let res = client.get("http://example.invalid/ping").send().await.unwrap();
            assert_eq!(res.status().as_u16(), 200);
            assert_eq!(res.text().await.unwrap(), "ok");

            let received = server.await.unwrap();
            assert!(
                received.starts_with("GET http://example.invalid/ping HTTP/1.1"),
                "unexpected proxy request: {received}"
            );
        });
    }

    #[test]
    fn client_uses_http_connect_for_https_target_with_wininet_https_slot() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
            let addr = listener.local_addr().unwrap();

            let server = tokio::spawn(async move {
                loop {
                    let (mut sock, _) = listener.accept().await.unwrap();
                    let mut buf = [0u8; 1024];
                    let n = sock.read(&mut buf).await.unwrap();
                    if n == 0 {
                        continue;
                    }
                    let req = String::from_utf8_lossy(&buf[..n]).to_string();
                    let resp = "HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
                    sock.write_all(resp.as_bytes()).await.unwrap();
                    return req;
                }
            });

            let snap = ProxySnapshot {
                enabled: true,
                raw_server: format!("http={};https={}", addr, addr),
                ..Default::default()
            };
            let client = apply_proxy_snapshot(
                reqwest::Client::builder().timeout(Duration::from_secs(3)),
                &snap,
            )
            .build()
            .unwrap();

            let err = client
                .get("https://api.spotify.com/v1/me")
                .send()
                .await
                .unwrap_err();
            assert_eq!(format_spotify_network_err(&err), SPOTIFY_NET_ERR_MSG);

            let received = server.await.unwrap();
            assert!(
                received.starts_with("CONNECT api.spotify.com:443 HTTP/1.1"),
                "expected plain HTTP CONNECT tunnel to local proxy, got: {received}"
            );
        });
    }

    #[test]
    fn dead_loopback_env_proxy_falls_back_to_direct() {
        // Bind and immediately drop a loopback port so we have a guaranteed closed local port
        let dead_addr = {
            let l = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
            l.local_addr().unwrap()
        };
        let snap = ProxySnapshot {
            env_http: format!("http://{}", dead_addr),
            env_https: format!("http://{}", dead_addr),
            ..Default::default()
        };
        let live = snap.resolve_live_routes();
        assert_eq!(live.http, None, "dead loopback HTTP proxy must be dropped");
        assert_eq!(live.https, None, "dead loopback HTTPS proxy must be dropped");
        assert_eq!(live.all, None);

        // Non-loopback remote proxy must NOT be dropped by local probe
        let remote_snap = ProxySnapshot {
            env_https: "http://198.51.100.10:8080".to_string(),
            ..Default::default()
        };
        assert_eq!(
            remote_snap.resolve_live_routes().https.as_deref(),
            Some("http://198.51.100.10:8080")
        );
    }

    #[test]
    fn unreachable_host_maps_to_friendly_spotify_message() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        rt.block_on(async {
            let snap = ProxySnapshot::default();
            let client = apply_proxy_snapshot(
                reqwest::Client::builder().timeout(Duration::from_secs(1)),
                &snap,
            )
            .build()
            .unwrap();

            let err = client
                .get("http://127.0.0.1:1/unreachable")
                .send()
                .await
                .unwrap_err();
            assert_eq!(format_spotify_network_err(&err), SPOTIFY_NET_ERR_MSG);
        });
    }

    #[test]
    fn live_system_proxy_capture_runs_cleanly() {
        let snap = ProxySnapshot::capture();
        let routes = snap.resolve_live_routes();
        println!("live proxy snapshot: {:?} -> live_routes: {:?}", snap, routes);
        assert!(routes.no_proxy.contains("127.0.0.1"));
    }
}
